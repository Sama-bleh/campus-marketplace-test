// Publishes business events (RequestCreated, ListingAutoHidden, UserSuspended ...)
// to an Amazon SQS queue, like Lab 8's social-write-events-queue.
//
// Why a queue? The API answers the user immediately; slower follow-up work
// (e-mail/notification sending, statistics) can be done later by a separate
// consumer without making the user wait. If that worker is down, messages wait
// safely in the queue (and failed ones go to the dead-letter queue).
//
// Publishing is "best effort": if SQS is unreachable we LOG the problem but the
// user's request still succeeds, because the database write already happened.
const logger = require('./logger');

let client = null;
let queueUrlPromise = null;

function getClient() {
  if (!client) {
    const { SQSClient } = require('@aws-sdk/client-sqs');
    client = new SQSClient({}); // region/endpoint come from the Lambda environment
  }
  return client;
}

function getQueueUrl(queueName) {
  if (!queueUrlPromise) {
    const { GetQueueUrlCommand } = require('@aws-sdk/client-sqs');
    queueUrlPromise = getClient()
      .send(new GetQueueUrlCommand({ QueueName: queueName }))
      .then((out) => out.QueueUrl)
      .catch((error) => { queueUrlPromise = null; throw error; });
  }
  return queueUrlPromise;
}

async function publishEvent(type, payload) {
  logger.audit(type, payload); // always in CloudWatch Logs, even without SQS

  const queueName = (process.env.EVENTS_QUEUE_NAME || '').trim();
  if (!queueName) return; // local development: no queue configured

  try {
    const { SendMessageCommand } = require('@aws-sdk/client-sqs');
    const QueueUrl = await getQueueUrl(queueName);
    await getClient().send(new SendMessageCommand({
      QueueUrl,
      MessageBody: JSON.stringify({ type, payload, occurredAt: new Date().toISOString() }),
      MessageAttributes: { eventType: { DataType: 'String', StringValue: type } },
    }));
  } catch (error) {
    logger.warn('EVENT_PUBLISH_FAILED', { type, message: error.message });
  }
}

module.exports = { publishEvent };
