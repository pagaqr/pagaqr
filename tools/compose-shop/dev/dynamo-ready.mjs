import { createHash, createHmac } from "node:crypto";

const endpoint = new URL("http://dynamodb:8000/");
const key = "testkey";
const body = "{}";
const region = "us-east-1";
const service = "dynamodb";
const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
const date = stamp.slice(0, 8);
const target = "DynamoDB_20120810.ListTables";
const sha = (value) => createHash("sha256").update(value).digest("hex");
const sign = (secret, value) => createHmac("sha256", secret).update(value).digest();
const signed = "content-type;host;x-amz-date;x-amz-target";
const headers = [
  "content-type:application/x-amz-json-1.0",
  "host:" + endpoint.host,
  "x-amz-date:" + stamp,
  "x-amz-target:" + target,
];
const request = ["POST", "/", "", ...headers, "", signed, sha(body)].join("\n");
const scope = [date, region, service, "aws4_request"].join("/");
const toSign = ["AWS4-HMAC-SHA256", stamp, scope, sha(request)].join("\n");
const secret = sign(sign(sign(sign("AWS4testsecret", date), region), service), "aws4_request");
const signature = sign(secret, toSign).toString("hex");

async function check() {
  const response = await fetch(endpoint, {
    method: "POST",
    body,
    redirect: "error",
    signal: AbortSignal.timeout(2500),
    headers: {
      "content-type": "application/x-amz-json-1.0",
      "x-amz-date": stamp,
      "x-amz-target": target,
      authorization:
        "AWS4-HMAC-SHA256 Credential=" +
        key +
        "/" +
        scope +
        ", SignedHeaders=" +
        signed +
        ", Signature=" +
        signature,
    },
  });
  const report = await response.json();
  if (!response.ok || !Array.isArray(report.TableNames)) process.exitCode = 1;
}
void check().catch(() => {
  process.exitCode = 1;
});
