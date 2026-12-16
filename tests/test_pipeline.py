import unittest,tempfile,struct,json
from pathlib import Path
from unittest.mock import patch
import pipeline as app
from demo import mannequin


class Pipeline(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        replacement=patch.object(app,'WORK',Path(tmp.name))
        replacement.start();self.addCleanup(replacement.stop)

    def test_round_trip(self):
        project=app.new_project()
        settings=app.read(project/'project.json')
        self.assertIn(['armL','elbowL'],settings['edges'])
        mapping={'armL':{'child':'elbowL','from':'shoulderL','to':'elbowL'},
                 'elbowL':{'child':'handL','from':'elbowL','to':'wristL'}}
        clip=app.solve(project,dict(mapping=mapping,cuts=[12],events=[18]))
        base=project/clip['take']
        frames=app.read(base/'motion.json')['frames']
        self.assertEqual(len(frames),96)
        self.assertTrue(frames[12]['cut'])
        self.assertEqual(frames[12]['points'],{})
        self.assertIn('elbowL',frames[24]['points'])
        glb=(base/'animated.glb').read_bytes()
        doc=json.loads(glb[20:20+struct.unpack_from('<I',glb,12)[0]])
        self.assertEqual(len(doc['animations'][0]['channels']),2)
        self.assertEqual(doc['animations'][0]['name'],'Video motion')
        self.assertEqual(app.read(base/'quality.json')['tracked'],2)
        other=app.solve(project,dict(mapping=mapping,cuts=[]))
        self.assertNotEqual(other['take'],clip['take'])
        self.assertEqual((base/'animated.glb').read_bytes(),glb)
        spec=app.replace_rig(project,mannequin())
        self.assertNotIn('mapping',spec)
        self.assertNotIn('take',spec)

    def test_import(self):
        example=app.new_project()
        job=app.new_project(example/'shot.mp4',mannequin(),start=1,seconds=1.5)
        spec=app.read(job/'project.json')
        self.assertEqual(spec['frames'],36)
        self.assertFalse(spec['example'])
        self.assertEqual(spec['keys'],{})
        with self.assertRaises(ValueError):app.save(job,{'cuts':[36]})
        with self.assertRaises(ValueError):app.replace_rig(job,b'bad')
        with self.assertRaises(ValueError):app.solve(job,{'mapping':{}})

if __name__=='__main__':unittest.main()
