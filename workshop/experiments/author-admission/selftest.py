"""Read-only harness controls. Not a substitute for CLI tests on the integrated ZIP."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import baseline
import catalog
import design
import evidence
import geometry
import review
import transfer
from evidence import BASE, CACHE, FIXTURE, HERE, LOCK, read, require

OLD = CACHE / 'author-review-1226/rc24'


class Plan:
    """Collect exact invocations without running a command or writing a file."""
    def __init__(self):
        self.registry = read(BASE / 'runtime/contracts/registry.json')
        self.lock = evidence.expectations()
        self.work, self.root, self.out = FIXTURE, BASE, LOCK.parent
        self.calls = {}
        self.api = []
        self.inputs = {}

    def batch(self, requests):
        self.api = requests

    def cli(self, name, args, test=None, **options):
        require(name not in self.calls, 'Duplicate command name')
        self.calls[name] = (args, test, options)

    def remember(self, path, value):
        self.inputs[path] = deepcopy(value)


class OfflineChecks(unittest.TestCase):
    def setUp(self):
        self.plan = Plan()

    def test_private_controls(self):
        lock = self.plan.lock
        self.assertEqual(set(lock['matrix']), {f'AU{i:02}' for i in range(1, 31)})
        self.assertEqual(len({(q['term'], q['category']) for q in lock['terms']}), 59)
        self.assertEqual(sum(q['source'].startswith('A09.') for q in lock['terms']), 12)
        for folder, expected_n in [(LOCK.parent, 1), (LOCK.parent / 'trial', 9)]:
            lines = (folder / 'SHA256SUMS').read_text('utf8').splitlines()
            self.assertEqual(len(lines), expected_n)
            for row in lines:
                self.assertEqual(evidence.digest(folder / row[66:]), row[:64])
        self.assertEqual(evidence.digest(LOCK.parent / 'trial/SHA256SUMS'),
                         '60816afe1e1adcb85d00d26aadc1b35fe275030d771339c2e8aa8f3c5ae54ebe')

    def test_legacy_evidence(self):
        facts = baseline.check()
        self.assertEqual(len(facts['records']), 42)
        self.assertEqual(facts['search']['counts'], {'hits': 20, 'empty': 13, 'reject': 1})

    def test_catalog_plan(self):
        catalog.catalog(self.plan)
        self.assertEqual(sum(k.startswith('q-') for k in self.plan.calls), 59)
        self.assertIn('asset-as-ref', self.plan.calls)
        self.assertEqual(sum(k.startswith('exact-') for k in self.plan.calls), 29)
        self.assertEqual(sum(k.startswith('q-') for k, *_ in self.plan.api), 59)
        for k in ('legacy-all', 'list-all', 'exact-studio', 'exact-snap', 'inspect-snap'):
            self.assertIn(k, self.plan.calls)
        old = deepcopy(self.plan.registry)
        check = self.plan.calls['legacy-all'][1]
        check(old)
        old[1]['license'] = ''
        with self.assertRaises(AssertionError):
            check(old)
        duplicate = [row for row in self.plan.calls.values() if row[0] == ['author', 'search', 'scene', 'natural@1']]
        self.assertEqual(len(duplicate), 1)
        self.assertEqual(len({entry[0] for entry in self.plan.api}), len(self.plan.api))

    def test_field_rejections(self):
        error = ('Capability /id E_CAPABILITY: natural@1 scene.framing.profile '
                 'camera perspective studio@1 railway@1 author inspect studio@1')
        catalog.field_error(error, 'natural@1')
        for missing in ('E_CAPABILITY', 'scene.framing.profile', 'perspective', 'camera',
                        'studio@1', 'railway@1', 'author inspect'):
            with self.assertRaises(AssertionError):
                catalog.field_error(error.replace(missing, ''), 'natural@1')

    def test_geometry_rejects_double_count_and_wrong_object(self):
        rows = read(OLD.parent / 'inputs2.json')['framing']['coverage']['outside']
        review.compare_coverage(0.95, rows, -0.30)
        with self.assertRaises(AssertionError):
            review.compare_coverage(0.95, rows, -0.31)
        for bad in [rows * 2, rows[:1], rows[:1] * 2, [rows[0], {**rows[1], 'id': 'red'}]]:
            with self.assertRaises(AssertionError):
                review.compare_coverage(0.95, bad, -0.30)

    def test_existing_protocol_variants(self):
        # Run *only* the read-only, exported rc.24 reference collector. It imports no project code.
        with patch.object(design, 'write', self.plan.remember):
            design.contracts(self.plan)
        calls, tests = [], []
        for name, (args, test, options) in self.plan.calls.items():
            if not name.startswith('refs-'):
                continue
            document = self.plan.inputs[BASE / args[-1]]
            calls.append({'fn': 'capabilityReferences', 'args': [document]})
            tests.append((name, test, options))
        proof = subprocess.run(['node', str(HERE / 'functions.mjs')], cwd=OLD,
                               input=json.dumps(calls).encode(), capture_output=True, timeout=30, check=True)
        self.assertFalse(proof.stderr)
        self.assertGreater(len(tests), 15)
        for result, (name, test, options) in zip(json.loads(proof.stdout), tests, strict=True):
            with self.subTest(case=name):
                if options.get('code') == 1:
                    self.assertRegex(result['error'], options['stream'])
                    test(result['error'])
                else:
                    test(result['value'])
        self.assertEqual(sum(k.startswith('assess-field-') for k in self.plan.calls), 4)
        self.assertEqual(len(self.plan.inputs[LOCK.parent / 'decisions.json']), 4)

    def test_motion_fixtures(self):
        tags = ['rail', 'wander', 'carry', 'anchors', 'large-support']
        levels = [geometry.motion(tag)[0] for tag in tags] + [geometry.offset_layout(self.plan)[0]]
        calls = [{'fn': 'capabilityReferences', 'args': [level]} for level in levels]
        proof = subprocess.run(['node', str(HERE / 'functions.mjs')], cwd=OLD,
                               input=json.dumps(calls).encode(), capture_output=True, timeout=30, check=True)
        for tag, row in zip(tags + ['offset'], json.loads(proof.stdout), strict=True):
            with self.subTest(tag=tag):
                self.assertNotIn('error', row)

    def test_boundary_arithmetic(self):
        old = read(evidence.CACHE / 'lens-doc-review-1226/inbox-oBe0jV/a.json')
        sample = {
            'manifest': deepcopy(old['manifest']),
            'sources': {name.replace('/1/', '/2/').replace('@1.', '@2.'): text
                        for name, text in old['sources'].items() if not name.endswith('.fit.json')},
        }
        n = transfer.padding_size(sample, transfer.LIMIT)
        # Compute the wire length independently with a three-byte surrogate and exact decimal width.
        for extra in (0, 1):
            names = transfer.SOURCES + [transfer.OPTIONAL[1], transfer.OPTIONAL[4]]
            sources = {name: '{} ' if name == 'budget.json' else sample['sources'][name] for name in names}
            count = 2 + n + extra
            sample['sources'] = sources
            sample['manifest']['files'] = transfer.file_rows(sources)
            sample['manifest']['files'][3]['bytes'] = count
            self.assertEqual(len(transfer.wire(sample)) - 3 + count, transfer.LIMIT + extra)


if __name__ == '__main__':
    unittest.main(verbosity=2)

