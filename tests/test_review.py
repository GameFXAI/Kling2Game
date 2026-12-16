import json
from pathlib import Path
import tempfile
import unittest
import subprocess
from unittest.mock import patch
import pipeline
from exporter import game_zip
from review import compare
import zipfile


class Review(unittest.TestCase):
    def test_controls(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(pipeline,'WORK',Path(tmp)):
            job=pipeline.new_project()
            for holds in [[[1,3],[2,5]],[[19,96]],[[34,34]],[[0,14]]]:
                with self.assertRaises(ValueError):
                    pipeline.save(job,dict(cuts=[9],holds=holds))
            spec=pipeline.solve(job,dict(cape=True,holds=[[2,6]],mapping={
                'armL':dict(child='elbowL',**{'from':'shoulderL','to':'elbowL'})}))
            with zipfile.ZipFile(job/game_zip(job,spec)['file']) as bundle:
                self.assertIn('cape.js',bundle.namelist())
                self.assertTrue(json.loads(bundle.read('scene.json'))['cape'])
            batches=compare([job/'shot.mp4']*3,job/'review',batch=31,cuts=[24])
            self.assertEqual(len(batches),4)
            self.assertEqual(batches[-1]['end'],95)
            for batch in batches:
                self.assertGreater(batch['live_ssim'],.999)
                self.assertEqual(batch['live_motion_error'],0)
                self.assertEqual(batch['old_mae'],0)

    def test_repeatable(self):
        subprocess.run(['node','--input-type=module','-e',"""
import {shotFrame,capeCache} from './web/cape.js'
import assert from 'node:assert/strict'
const holds=[[12,22]]
assert.deepEqual([11,12,17,22,23].map(n=>shotFrame(n,holds)),[11,12,12,12,23])
const a=capeCache(.46),b=capeCache(.46)
const slice=a.at(3).slice()
const later=a.at(72)
assert(later.every(Number.isFinite))
assert.deepEqual(a.at(3),slice)
assert.deepEqual(later,b.at(72))
assert.deepEqual(slice.slice(0,3*a.cols),later.slice(0,3*a.cols))
assert.notDeepEqual(slice,later)
"""],cwd=pipeline.ROOT,check=True)
