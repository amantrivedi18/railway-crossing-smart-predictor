# railway-crossing-smart-predictor
# RailiiWay India

RailiiWay India is a fresh project for checking railway crossing status across India.

It includes:

- a frontend dashboard for searching crossings by city, state, route, and status
- a live local API server that serves crossings, estimates, and history from a backend data file
- sample crossings from Gujarat, Maharashtra, Tamil Nadu, Uttar Pradesh, West Bengal, Bihar, Rajasthan, and Karnataka
- a detail view for route notes and expected closure windows
- an operator panel to simulate live status updates
- AWS backend starter files for Lambda, API Gateway, and DynamoDB

## Project structure

- `frontend/index.html`: main UI
- `frontend/app.js`: filtering, rendering, and admin simulation
- `frontend/data/crossings.js`: sample all-India crossing data
- `backend/data/live-db.json`: demo history database for gate timing estimates
- `backend/data/*.csv`: optional Kaggle delay dataset import file with `railway_delay` in the filename
- `backend/lambda/getCrossings.mjs`: read API example
- `backend/lambda/updateCrossingStatus.mjs`: update API example
- `infra/template.yaml`: AWS SAM starter template

## How to run the web app

From `C:\Users\AMAN\Desktop\raliiway app`:

```bash
npm start
```

Then open `http://localhost:4173`.

You can still open `frontend/index.html` directly in a browser if you prefer, but `npm start` is the easier web app flow.

## Free internet APIs added

This project now uses free OpenStreetMap services through the local server:

1. Nominatim for place search in India
2. Overpass API for nearby mapped railway level crossings
3. GitHub-hosted Indian Railways station and train datasets for search suggestions
4. Optional Kaggle railway delay CSV for historical delay insights

The app proxies these requests through `server.mjs` and caches results in memory.

Reference docs:

- Nominatim Search API: https://nominatim.org/release-docs/develop/api/Search/
- Nominatim Usage Policy: https://operations.osmfoundation.org/policies/nominatim/
- Overpass API: https://wiki.openstreetmap.org/wiki/Overpass_API
- datameet/railways dataset: https://github.com/datameet/railways
- Kaggle Indian Railway Delay Dataset: https://www.kaggle.com/datasets/vishwassrivastava1/indian-railway-delay-dataset

Important:

- these APIs help find real crossing locations
- the GitHub dataset helps suggest train names and station names
- the Kaggle dataset can add old delay patterns if you place its CSV in `backend/data/` and keep `railway_delay` in the filename
- they do not provide reliable live open or closed gate status
- live status still needs operator updates, sensors, or an official railway feed

## Recommended AWS production architecture

1. Store crossing master data and live updates in DynamoDB.
2. Expose public search and status APIs with API Gateway and Lambda.
3. Add Cognito login for gate operators, district admins, or trusted volunteers.
4. Host the frontend with S3 and CloudFront.
5. Add EventBridge jobs to refresh estimated schedules.
6. Add IoT Core if gate sensors or barrier devices are installed later.

## Important limitation

This app can only be truly reliable if it receives live data.

Best options:

- gate operator updates
- station control updates
- local authority dashboard
- barrier sensor or camera integration
- official railway movement feed if one is available to your project

Without live data, the app can only show estimates.

## Good next step

The strongest next improvement is to connect the operator panel to the Lambda API and move the sample data into DynamoDB so crossings can be managed for all India from one backend.
