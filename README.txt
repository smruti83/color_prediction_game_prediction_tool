WINGO HISTORY ANALYZER v1.2.0 (READ-ONLY)
========================================

WHAT IT DOES
- Reads visible history rows from the currently open WinGo game-history page.
- Attempts to navigate the site's visible pagination controls for up to 288 pages.
- Sends extracted period, number, Big/Small and derived colour values to a local ML analyzer.
- Compares Random Forest, Extra Trees and Logistic Regression on a chronological holdout.
- After holdout scoring, refits the candidate models on all collected rounds for the next-result probability estimate.
- Displays an explicit “NEXT RESULT NUMBER ESTIMATE” plus top-three candidates and Big/Small probabilities.
- Exports collected rounds to CSV.
- Does not place bets, deposit/withdraw funds, or request/store passwords or OTPs.

IMPORTANT LIMITS
- No system can promise 100% profit or 0% loss. If outcomes are independent/random, earlier results do not reliably predict the next one.
- Model scores are experimental and may not be calibrated probabilities.
- The extension only reads text exposed in the page DOM, open shadow roots, and same-origin frames. It cannot read canvas-only content, closed shadow roots, cross-origin frame content, or hidden server data.
- Pagination is best-effort because the site's actual live DOM/controls can change. Verify the final unique-round and page counts.
- The package was locally tested with screenshot-derived parser fixtures, JS syntax checks and synthetic-data ML tests. The authenticated live website and real 200-page navigation have NOT been verified from this environment.

WINDOWS SETUP
1. Extract this ZIP to a permanent folder, e.g. Downloads\wingo_click_agent.
2. Double-click run_analyzer.bat and keep its terminal window open.
3. Open Chrome: chrome://extensions
4. Turn Developer mode ON.
5. Remove the old "WinGo History Analyzer" extension to avoid duplicate buttons.
6. Click Load unpacked and select this ZIP's extension subfolder.
7. Open https://ok3mh8rgit.com/ (or the www version), sign in yourself, and open WinGo Game History.
8. Keep the visible rows and page counter on screen. Click the floating "AI History" button.
9. Start with Pages to scan = 2. Click Scan history + analyze. Verify unique round count and CSV output.
10. Only after a successful 2-page test, increase the page count (up to 288).

LOCAL SERVICE CHECK
Open http://127.0.0.1:8765/health. Expected JSON includes {"status":"ok"}.
The root page returns service info; it is not a dashboard.

IF THE EXTENSION SAYS "NO HISTORY ROWS DETECTED"
- Confirm the WinGo Game History tab is active (not Chart or My History).
- Refresh the game page once and keep rows/page counter visible.
- If using DevTools Console, check the execution-context dropdown at the top of Console. The screenshot previously showed "warmup.html" selected, which is the wrong page context. Select the top-level ok3mh8rgit.com page context (often labelled "top" or the site host), not warmup.html.
- The extension's own scan runs in the target page context and shows diagnostics if it cannot find period-like text.
- Do not paste unknown snippets into Console. No Console code is needed to run the extension.

MODEL DETAILS
- 0-4 are Small; 5-9 are Big, matching the labels in the supplied screenshots.
- Feature generation uses only earlier rounds; the target round is excluded from its own features.
- Training uses a chronological holdout (later results are held out). A majority-class baseline is reported.
- If the ensemble does not beat the baseline, the report explicitly says no predictive advantage was demonstrated.

PRIVACY
- The agent does not read or send account passwords, OTPs, payment details, cookies or browser storage.
- Only visible history rows are sent to the local service at 127.0.0.1.
- No bets are placed.

VERSION 1.2.0 NOTES
- The panel now explicitly labels the highest-ranked number candidate as NEXT RESULT NUMBER ESTIMATE.
- Holdout accuracy and baseline keys are displayed from the actual analyzer response.
- If data is insufficient or training fails, the panel explains why no estimate is available.
- A ranked candidate is an experimental model estimate, not a sure outcome or betting recommendation.

AUTO CSV DOWNLOADS
------------------
Automatic CSV downloads are disabled in this build. Scanning and analysis continue normally.
Existing CSV files in your Downloads folder are not deleted.
