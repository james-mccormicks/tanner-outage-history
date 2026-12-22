# Tanner Electric outage history

An unofficial page that shows Tanner Electric outages over time.

- `index.html` is the page, served by GitHub Pages from the `main` branch.
- `.github/workflows/check.yml` runs `check.mjs` about every 30 minutes and commits the result to the `data` branch.
- The page reads its history from the `data` branch and gets current outages straight from the utility's map feed.

GitHub can start scheduled jobs late or skip some, so checks are not evenly spaced. It also turns off scheduled jobs after 60 days without repository activity. If the history stops growing, open the **Actions** tab and re-enable the workflow.

To try it locally, run `node check.mjs`, then serve this folder with any static web server.
