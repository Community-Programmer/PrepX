# Interview Report Lambda

Turns a finished interview into the report shown on `/results?id=<interview_id>`.

## Pipeline

```
Interview ends
      │
      ├─ agent stops egress ────────▶ s3://<bucket>/interviews/<id>/recording.mp4
      │                                      │  (S3 ObjectCreated, suffix .mp4)
      │                                      ▼
      │                              Lambda ─▶ Rekognition StartFaceDetection
      │                                      │
      │                                      ▼  (SNS, job complete)
      │                              Lambda ─▶ POST /api/results/<id>/proctoring
      │
      └─ agent uploads transcript ──▶ s3://<bucket>/interviews/<id>/transcript.json
                                             │  (S3 ObjectCreated, suffix transcript.json)
                                             ▼
                                     Lambda ─▶ POST /api/results/<id>/generate
                                             │
                                             ▼
                                     FastAPI: Gemini scores it → `results` collection
                                             → interview status = "analyzed"
                                             ▼
                                     ResultsPage polls /status and renders
```

The two S3 objects are written independently — LiveKit uploads the recording on
its own schedule after `stop_egress`, while the agent writes the transcript
inline. Neither waits for the other, so each gets its own trigger. The report is
generated from the transcript and does not block on the video; proctoring is
merged in whenever Rekognition finishes, in either order.

## Pull mode

The API can also read the artifacts from S3 itself, so AWS never has to reach
it — useful on a developer machine with no public URL. Set `RESULTS_S3_*` in
`python-server/.env` (see the root `.env.example`). Whenever a client asks for
results, the API checks S3 at most every 10 seconds, scores a new or longer
`transcript.json`, and merges `proctoring.json`, which this Lambda always saves
next to the recording. The same credentials sign the recording playback link.

Push and pull can be enabled together. Leave `api_base_url` empty to turn push off.

## Why the transcript, not AWS Transcribe

The agent's transcript comes from the live Deepgram stream, which knows exactly
which turns were the interviewer's and which were the candidate's. Re-running
STT over the mixed-down MP4 would pay for transcription twice, add minutes of
latency, and reduce speaker attribution to diarization guesswork on a single
mixed track.

## Deploy

Everything below is Terraform — see [`terraform/`](terraform/). Nothing here
needs to be clicked in the console.

```bash
cd lambda/interview-report/terraform
cp terraform.tfvars.example terraform.tfvars   # fill in 4 values
terraform init
terraform plan      # read this before applying
terraform apply
```

It creates: the Lambda (zipped from `handler.py` — no dependencies to build,
`boto3` ships in the runtime), its execution role, the Rekognition publish role,
the SNS completion topic and subscription, both S3 notification rules, an SQS
dead-letter queue, a CloudWatch log group with retention, and an alarm that
fires when a report lands in the DLQ.

The bucket itself is **not** created — it already exists, the agent records into
it. Terraform reads it with a data source and fails early if the name is wrong.

### Environment variables

Terraform sets these on the function; listed here for when you read the console.

| Variable | Required | Notes |
|---|---|---|
| `API_BASE_URL` | for push mode | e.g. `https://api.example.com` — no trailing slash; empty for pull mode |
| `INTERNAL_API_SECRET` | yes | must match `INTERNAL_API_SECRET` on the FastAPI server |
| `REKOGNITION_ROLE_ARN` | for proctoring | role Rekognition assumes to publish to SNS |
| `REKOGNITION_SNS_TOPIC` | for proctoring | topic ARN this Lambda also subscribes to |
| `ENABLE_PROCTORING` | no | `false` skips the video pass entirely |

Generate the secret with `openssl rand -hex 32`. If `INTERNAL_API_SECRET` is
unset server-side the internal endpoints return 503 — they fail closed rather
than falling open.

### S3 triggers

Two notifications on the recordings bucket, both targeting this function:

| Prefix | Suffix | Path |
|---|---|---|
| `interviews/` | `transcript.json` | report generation |
| `interviews/` | `.mp4` | proctoring |

The suffixes must be exact. The agent sets `disable_manifest=True` on the egress
so LiveKit does not also write `recording.mp4.json`, which would otherwise fire
the function a second time.

> **If the bucket already has other event notifications**, set
> `manage_bucket_notification = false`. Terraform's notification resource is
> authoritative for the entire bucket and would silently delete them.

## Failure behaviour

| Situation | Result |
|---|---|
| Audio-only (voice-mode) interview | `StartFaceDetection` refuses; proctoring fields stay at `-1` and render as "—". The written report is unaffected. |
| Rekognition finishes before the transcript | Proctoring is parked on a partial `results` document; the transcript pass merges it in. |
| Rekognition fails or never fires | Report still generates; proctoring stays unmeasured. |
| Empty transcript | `results.status = "failed"` with a message, so the page stops polling and explains itself. |
| LLM call fails | Same — recorded as `failed` rather than looping forever. |

## Avatar mode and face counting

In `3d-avatar` interviews the room composite shows the avatar's face alongside
the candidate's, so two faces is the baseline. `_looks_like_avatar_layout`
detects this (two or more faces in >60% of sampled frames) and only flags
`additional_person_detected` above that baseline — otherwise every avatar
interview would be flagged for having a second person present.
