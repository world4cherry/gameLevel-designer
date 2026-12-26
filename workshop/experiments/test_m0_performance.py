"""Synthetic boundary checks. No device observations here."""
import unittest
from m0_performance import calculate, template


def example():
    case = template()
    case.update(android="mock", browser="test", gateway="test",
                url="https://example.invalid", tool="synthetic",
                packageSha256="a"*64, framesSha256="b"*64, networkSha256="c"*64)
    for i, row in enumerate(case["cold"]):
        row.update(traceSha256=str(i)*64, cleared=True, restarted=True, uncached=True,
                   responded=True, firstPresentMs=[4999, 1, 2][i],
                   inputMs=[2, 5000, 1][i], physicsAndAssetsMs=[1, 2, 8000][i])
    case["segments"] = [dict(startUs=t, endUs=t+15_000_000,
                             presentUs=[t+j*1_000_000//30 for j in range(450)])
                        for t in (0, 19_000_000)]
    return case


class TestArithmetic(unittest.TestCase):
    def test_exact_thresholds(self):
        r = calculate(example())
        self.assertEqual(r["coldMs"], [4999, 5000, 8000])
        self.assertEqual((r["fps"], r["seconds"], r["gapP95Ms"]), (30, 30, 33.334))
        self.assertTrue(r["coldThreshold"] and r["fpsThreshold"])

    def test_no_rounding_or_shortening(self):
        d = example()
        d["cold"][1]["inputMs"] += .01
        d["segments"][1]["presentUs"].pop()
        r = calculate(d)
        self.assertFalse(r["coldThreshold"])
        self.assertFalse(r["fpsThreshold"])

    def test_unresponsive_even_when_fast(self):
        d = example()
        d["cold"][0]["responded"] = False
        for value in (4999, None):
            d["cold"][0]["firstPresentMs"] = value
            self.assertFalse(calculate(d)["coldThreshold"])
            self.assertEqual(calculate(d)["noResponse"], [1])

    def test_gaps_keep_stalls_but_exclude_reset(self):
        d = example()
        d["segments"][0]["presentUs"] = [0, 1_000_000]
        d["segments"][1]["presentUs"] = [19_000_000, 20_500_000]
        r = calculate(d)
        self.assertEqual(r["gapP95Ms"], 1500)
        self.assertEqual(r["fps"], 4/30)

    def test_cannot_pass_without_frame_intervals(self):
        d = example()
        d["segments"] = [dict(startUs=t, endUs=t+33_333, presentUs=[t])
                         for t in range(0, 30_000_000, 33_333)]
        with self.assertRaisesRegex(ValueError, "P95"):
            calculate(d)

    def test_empty_segment_needs_stall_evidence_and_counts_toward_duration(self):
        d = example()
        d["segments"][0]["presentUs"] = []
        with self.assertRaises(ValueError):
            calculate(d)
        d["segments"][0]["stallSha256"] = "f"*64
        self.assertEqual(calculate(d)["fps"], 15)

    def test_block_invalid(self):
        for edit in (lambda d: d.update(url="http://localhost"),
                     lambda d: d.update(url="https://:secret@example.invalid"),
                     lambda d: d.update(url="https://example.invalid:bad"),
                     lambda d: d.update(downMbps=11),
                     lambda d: d.update(rttMs=0),
                     lambda d: d.update(tool=""),
                     lambda d: d["cold"].pop(),
                     lambda d: d["cold"][0].update(uncached=False),
                     lambda d: d["cold"][1].update(traceSha256="0"*64),
                     lambda d: d["cold"][1].update(inputMs=float("nan")),
                     lambda d: d["cold"][0].update(responded=1),
                     lambda d: d["segments"][0].update(endUs=14_999_999),
                     lambda d: d["segments"][1].update(startUs=1000),
                     lambda d: d["segments"][0].update(presentUs=[1, 1]),
                     lambda d: d["segments"][0].update(presentUs=[10, 1]),
                     lambda d: d["segments"][0].update(presentUs=[15_000_000])):
            d = example()
            edit(d)
            with self.subTest(change=edit), self.assertRaises(ValueError):
                calculate(d)


if __name__ == "__main__":
    unittest.main()
