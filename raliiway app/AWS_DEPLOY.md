# Deploy To AWS

This project can now run as:

- a static frontend
- an AWS Lambda API
- an API Gateway HTTP API

The current AWS backend still reads packaged history files from `backend/data/`.
That makes it a real deployed app, even though the prediction data is still based on old records.

## 1. Install tools

Install these first:

1. AWS CLI
2. AWS SAM CLI

Then configure your AWS account:

```bash
aws configure
```

You will enter:

- AWS Access Key ID
- AWS Secret Access Key
- region, for example `ap-south-1`
- output format, for example `json`

## 2. Deploy the backend API

From this folder:

```bash
cd "C:\Users\AMAN\Desktop\raliiway app"
sam build --template-file infra/template.yaml
sam deploy --guided --template-file infra/template.yaml
```

When SAM asks questions:

1. Stack name: `railiiway-india`
2. AWS Region: your region, for example `ap-south-1`
3. Confirm changes before deploy: `Y`
4. Allow SAM to create IAM roles: `Y`
5. AllowedOrigin:
   For testing you can use `*`
   For production use your frontend URL
6. Save arguments to samconfig.toml: `Y`

After deploy, SAM prints an output named `HttpApiUrl`.

That is your backend base URL.

Example:

```text
https://abc123def.execute-api.ap-south-1.amazonaws.com
```

## 3. Point the frontend to AWS

Open:

- [config.js](C:/Users/AMAN/Desktop/raliiway%20app/frontend/config.js)

Replace it with your API URL:

```js
window.RAILIIWAY_CONFIG = {
  apiBase: "https://YOUR_HTTP_API_ID.execute-api.YOUR_REGION.amazonaws.com"
};
```

You can also copy from:

- [config.aws.example.js](C:/Users/AMAN/Desktop/raliiway%20app/frontend/config.aws.example.js)

## 4. Publish the frontend

The easiest option is AWS Amplify Hosting.

If you want simple static hosting, use S3.

### Option A: Amplify Hosting

1. Open AWS Amplify in the console
2. Create a new app
3. Choose static site or Git-based deploy
4. Upload the `frontend` folder or connect your repo
5. Make sure `config.js` contains your deployed API URL

### Option B: S3 static hosting

Create a bucket:

```bash
aws s3 mb s3://YOUR-RAILIIWAY-FRONTEND-BUCKET
```

Upload the frontend files:

```bash
aws s3 sync frontend s3://YOUR-RAILIIWAY-FRONTEND-BUCKET
```

Then enable static website hosting in the S3 bucket settings.

## 5. Test the live app

Check the backend:

```bash
curl "https://YOUR_HTTP_API_ID.execute-api.YOUR_REGION.amazonaws.com/api/live-crossings"
```

Check a crossing:

```bash
curl "https://YOUR_HTTP_API_ID.execute-api.YOUR_REGION.amazonaws.com/api/crossing-status?crossingId=gj-bardoli-mandvi"
```

Then open your frontend URL and verify:

1. the main status card loads
2. train suggestions work
3. place search works
4. crossing lookup works

## 6. How this helps right now

This already gives you:

- a real public app
- a real cloud API
- historical prediction from your gate records
- optional delay context from the Kaggle CSV

## 7. Best next improvements

After this deploy works, improve accuracy in this order:

1. Move `live-db.json` records into DynamoDB
2. Add an admin update API that writes to DynamoDB
3. Upload Kaggle or other delay CSV files to S3 and import them with Lambda
4. Add operator login with Cognito
5. Add gatekeeper or station update screens

## 8. What is still not real-time

This deployed version is still a prediction app, not a true live train telemetry app.

It becomes more accurate when you add:

- more gate history
- more train delay history
- operator updates
- sensors
- official train movement data if you obtain it later
