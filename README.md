# AGOGO Maintenance Tracker

Fleet maintenance tracker: log services with costs, log odometer readings, and see which services are due by mileage or time. Live countdown timers for tire and battery age on every vehicle.

## Pages
- **Fleet** (`/`) — every vehicle with current mileage, tire and battery countdowns, and due/overdue service chips. Log mileage from here.
- **Log service** — pick a vehicle, enter items, cost, mileage at service, date.
- **Entries** — full service log grouped by vehicle, monthly filter, TXT export.
- **Vehicle details** — per-vehicle services table (last done / due), mileage history, service history, install dates and life spans for tires and battery, baselines for services with no logged entry.
- **Service rules** — interval in miles and/or months per service. Rows flagged *placeholder* are guesses; replace with the real thresholds.
- **Vehicles** — add or retire vehicles, edit plates and install dates.

## How "due" is worked out
For each service rule and vehicle: last done = newest matching log entry or baseline. Due at `last mileage + interval_miles` and/or `last date + interval_months`, whichever comes first. **Due soon** inside `soon_miles` / `soon_days`; **Overdue** past it. Logging a service whose rule *resets* a timer (battery replacement, tire replacement) updates that install date automatically.

## Run
```
npm install
DATABASE_URL=postgresql://... node server.js        # Railway injects DATABASE_URL
# local Postgres without SSL: PGSSL=disable
```
On first start the server creates the tables, imports `vehicles.json` once, and seeds placeholder service rules. After that the database is the source of truth for vehicles.

## API
`GET /api/vehicles` (with status) · `GET /api/vehicles/:id` · `POST /api/vehicles` · `PATCH /api/vehicles/:id` · `POST /api/vehicles/:id/mileage` · `DELETE /api/mileage/:id` · `GET|POST /api/rules`, `PUT|DELETE /api/rules/:id` · `POST /api/vehicles/:id/baseline` · `DELETE /api/baselines/:id` · `GET|POST|PUT /api/log` (unchanged).

## Screenshots while redesigning
```
npm install                     # installs playwright as a dev dependency
npx playwright install chromium # once
node server.js &                # or your Railway/local DATABASE_URL
npm run screenshots             # writes shots/*.png (desktop + mobile) and lists console errors
```
