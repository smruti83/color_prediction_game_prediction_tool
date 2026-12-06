import random
import unittest

from analyzer import analyze_rows


class AnalyzerTests(unittest.TestCase):
    def test_insufficient_data(self):
        rows = [{'period': str(2026111700000 + i), 'number': i % 10} for i in range(30)]
        out = analyze_rows(rows)
        self.assertEqual(out['status'], 'insufficient_data')
        self.assertEqual(out['rounds'], 30)

    def test_deduplicate_periods_and_train(self):
        rng = random.Random(42)
        rows = []
        for i in range(420):
            rows.append({'period': str(2026000000000 + i), 'number': rng.randrange(10)})
        rows.append(rows[-1])
        out = analyze_rows(rows)
        self.assertEqual(out['status'], 'ok')
        self.assertEqual(out['rounds'], 420)
        self.assertEqual(out['unique_periods'], 420)
        self.assertEqual(len(out['number_candidates']), 3)
        self.assertAlmostEqual(out['big_small']['Big_percent'] + out['big_small']['Small_percent'], 100.0, places=1)
        self.assertIn('Random Forest', out['model_evaluation'])


if __name__ == '__main__':
    unittest.main()
