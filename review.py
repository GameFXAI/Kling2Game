"""Compare synchronized renders. No uploads, audio, optical alignment or retiming."""
from pathlib import Path
import argparse
import csv
import json
import cv2 as cv
import numpy as np


def ssim(a, b):
    def blur(x):
        return cv.GaussianBlur(x, (11, 11), 1.5)
    x, y = blur(a), blur(b)
    numerator = (2*x*y + 6.5025) * (2*(blur(a*b)-x*y) + 58.5225)
    denominator = (x*x+y*y+6.5025) * (blur(a*a+b*b)-x*x-y*y+58.5225)
    return float((numerator/denominator).mean())


def compare(paths, out, batch=24, region=(0, 0, 1, 1), cuts=()):
    """Return one row per batch, including any final partial batch."""
    if len(paths) not in (2, 3) or batch < 1:
        raise ValueError('Provide reference, candidate, optional baseline, and a positive batch size')
    x, y, w, h = region
    if not (0 <= x < x+w <= 1 and 0 <= y < y+h <= 1):
        raise ValueError('Expected normalized left,top,width,height inside the image')
    out = Path(out)
    out.mkdir(exist_ok=True, parents=True)
    streams = [cv.VideoCapture(str(p)) for p in paths]
    fps = [v.get(cv.CAP_PROP_FPS) for v in streams]
    sizes = [(v.get(3), v.get(4)) for v in streams]
    previous = None
    frames = []
    batches = []
    tiles = []
    try:
        if min(fps) <= 0 or max(fps)-min(fps) > .001:
            raise ValueError('Check video paths and frame rates. Use matching constant-fps exports.')
        if any(abs(a/b - sizes[0][0]/sizes[0][1]) > .012 for a,b in sizes):
            raise ValueError('Unequal aspect ratios. Register the cameras before scoring.')
        target = (240, max(12, round(240*h*sizes[0][1]/(w*sizes[0][0]))))
        if target[1] > 2048:
            raise ValueError('Region is too narrow')
        while True:
            images = [v.read()[1] for v in streams]
            if any(a is None for a in images):
                if not all(a is None for a in images):
                    raise ValueError('Unequal frame counts at frame '+str(len(frames)))
                break
            scaled = []
            for im in images:
                height, width = im.shape[:2]
                roi = im[round(y*height):round((y+h)*height), round(x*width):round((x+w)*width)]
                if not roi.size:
                    raise ValueError('Empty crop')
                scaled.append(cv.resize(roi, target, interpolation=cv.INTER_AREA))
            gray = [cv.cvtColor(im,cv.COLOR_BGR2GRAY).astype(np.float32) for im in scaled]
            i = len(frames)
            row = dict(frame=i)
            if previous is not None and i not in cuts:
                motion = [cv.resize(abs(p-q),(12,7),interpolation=cv.INTER_AREA) for p,q in zip(gray,previous)]
                row['reference_change'] = float(motion[0].mean())
            else:
                motion = None
            for k, prefix in enumerate(['live_', 'old_'][:len(paths)-1],1):
                row[prefix+'mae'] = float(cv.absdiff(scaled[0],scaled[k]).mean())
                row[prefix+'ssim'] = ssim(gray[0],gray[k])
                if motion is not None:
                    row[prefix+'change'] = float(motion[k].mean())
                    row[prefix+'motion_error'] = float(abs(motion[k]-motion[0]).mean())
            previous = gray
            frames.append(row)
            tiles.append(np.hstack([scaled[0], *scaled[:0:-1]]))
            if len(tiles) == batch:
                save_batch(frames[-batch:], tiles, batches, out)
                tiles.clear()
        if tiles:
            save_batch(frames[-len(tiles):], tiles, batches, out)
        if not frames:
            raise ValueError('Empty video')
    finally:
        for v in streams:
            v.release()
    for name, rows in [('frames',frames), ('batches',batches)]:
        keys = list(dict.fromkeys(k for row in rows for k in row))
        with (out/(name+'.csv')).open('w',newline='',encoding='utf8') as fp:
            writer = csv.DictWriter(fp,fieldnames=keys)
            writer.writeheader()
            writer.writerows(rows)
    (out/'run.json').write_text(json.dumps(dict(fps=fps[0],region=region,batch=batch,
        cuts=list(cuts),count=len(frames),size=target),indent=2),encoding='utf8')
    baseline = len(paths)==3
    labels = ['Frames','Mean SSIM','RGB error','Motion error','Worst SSIM frame']
    if baseline:
        labels += ['Old SSIM','SSIM change']
    lines = []
    for b in batches:
        values = [str(b['start'])+'–'+str(b['end']),format(b['live_ssim'],'.3f'),
            format(b['live_mae'],'.2f'),format(b.get('live_motion_error',float('nan')),'.2f'),
            '<a href="worst-%05d.jpg">%d</a>'%(b['start'],b['worst'])]
        if baseline:
            values.extend([format(b['old_ssim'],'.3f'),format(b['live_ssim']-b['old_ssim'],'+.3f')])
        lines.append('<tr>'+''.join('<td>'+s+'</td>' for s in values)+'</tr>')
    page = """<!doctype html><meta charset="utf-8"><title>Frame review</title>
<style>body{background:#121619;color:#eee;font:16px system-ui;max-width:1080px;margin:5% auto;padding:16px}
td,th{padding:10px 14px;text-align:right;border-bottom:1px solid #444}a{color:#d4fc78}tr:hover{background:#243335}</style>
<h1>Frame review</h1><p>Higher SSIM and lower errors are better. Click a frame to inspect the weakest structural match.
Scores measure visual similarity, not artistic quality. A static image can score well despite missing motion.</p>"""
    page += '<p>Image order is reference, '+('baseline, ' if baseline else '')+'live.</p>'
    page += '<table><tr>'+''.join('<th>'+s+'</th>' for s in labels)+'</tr>'+''.join(lines)+'</table>'
    (out/'index.html').write_text(page,encoding='utf8')
    return batches


def save_batch(rows, tiles, batches, out):
    worst = min(range(len(rows)), key=lambda j: rows[j]['live_ssim'])
    record = dict(start=rows[0]['frame'],end=rows[-1]['frame'],worst=rows[worst]['frame'])
    for k in sorted(set().union(*rows)-{'frame'}):
        record[k] = float(np.mean([r[k] for r in rows if k in r]))
    batches.append(record)
    if not cv.imwrite(str(out/('worst-%05d.jpg'%record['start'])),tiles[worst]):
        raise IOError('Cannot save review images')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reference')
    parser.add_argument('candidate')
    parser.add_argument('--baseline')
    parser.add_argument('--out',required=True)
    parser.add_argument('--batch',type=int,default=24)
    parser.add_argument('--region',type=float,nargs=4,default=(0,0,1,1))
    parser.add_argument('--cuts',type=int,nargs='*',default=[])
    args=parser.parse_args()
    cv.setNumThreads(2)
    result=compare([args.reference,args.candidate]+([args.baseline] if args.baseline else []),
        args.out,args.batch,args.region,args.cuts)
    print(len(result),'batches saved in',args.out)
