// AWS LAMBDA entry point. Handler setting on every function: src/lambda.handler
//
// API Gateway (HTTP API, payload v2.0) calls handler(event, context) with a JSON
// "event" describing the HTTP request. serverless-http converts that event into a
// normal Express req/res, runs our app, and converts the answer back.
// => the SAME Express code runs on your laptop and on Lambda.
//
// "Cold start": the first call to a new Lambda copy runs init() (load secrets,
// build the app). Later calls to the same copy reuse it, which is why it is cached.
const serverless = require('serverless-http');
const { loadConfig } = require('./config');
const { createApp, ALL_SERVICES } = require('./app');

let handlerPromise = null;

async function init() {
  await loadConfig();
  const name = (process.env.SERVICE_NAME || 'all').trim();
  const services = name === 'all' ? ALL_SERVICES : [name];
  const app = createApp({ services });
  return serverless(app, {
    // Keep the raw API Gateway event so middleware can read the real client IP.
    request(req, event) {
      req.apiGatewayEvent = event;
    },
  });
}

exports.handler = async (event, context) => {
  if (!handlerPromise) {
    handlerPromise = init().catch((error) => {
      handlerPromise = null; // let the next request try again
      throw error;
    });
  }
  const handle = await handlerPromise;
  return handle(event, context);
};
