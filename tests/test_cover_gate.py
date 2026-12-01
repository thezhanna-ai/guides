"""Живая публикация без обложки блокируется до записи файлов."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from test_indexing import generator

class CoverGateTest(unittest.TestCase):
    def test_gate_rejects_missing_unsafe_and_symlinked_live_images(self):
        module = generator()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()/'site'
            root.mkdir()
            (root/'data').mkdir()
            registry = root/'data/statyi.json'
            registry.write_text(json.dumps({'statyi':[{'slug':'example','status':'live','oblozhka':False}]}))
            outside = root.parent/'outside-cover-gate.tmp'
            outside.write_text('outside')
            try:
                (root/'escape.webp').symlink_to(outside)
                (root/'robots.txt').write_text('User-agent: *')
                for covers in [{}, {'example':{'image':'missing.webp'}}, {'example':{'image':str(outside)}}, {'example':{'image':'../outside-cover-gate.tmp'}}, {'example':{'image':'escape.webp'}}, {'example':{'image':'robots.txt'}}]:
                    with self.subTest(covers=covers), patch.multiple(module,KORNI=root,REESTR=registry), patch.object(module,'zagruzit_oblozhki',return_value=covers):
                        with self.assertRaisesRegex(ValueError,'обложка'):
                            module.proverit_oblozhki()
            finally:
                outside.unlink()

    def test_build_with_missing_live_cover_writes_nothing(self):
        from test_indexing import IndexingTest
        helper = IndexingTest()
        with tempfile.TemporaryDirectory() as directory:
            root = helper.fixture(directory)
            path = root/'data/OBLOZHKI.json'
            covers = json.loads(path.read_text())
            del covers[next(iter(covers))]
            path.write_text(json.dumps(covers))
            before = {p:p.read_bytes() for p in root.rglob('*') if p.is_file()}
            with self.assertRaisesRegex(ValueError,'обложка'):
                helper.run_generator(root)
            self.assertEqual(before,{p:p.read_bytes() for p in root.rglob('*') if p.is_file()})
