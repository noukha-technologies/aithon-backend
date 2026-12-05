# CareBridge API — contract for mobile, web and AI

Base URL: local `http://localhost:5000`, shared `https://hackathon-api.noukha.in`.

**Every response** uses one envelope: `{ "status": "ok", "data": { ... } }`. Errors look like `{ "status": "error", "message": "..." }`.
**Auth:** send `Authorization: Bearer <access_token>` on everything except `/share/:token...`. A `401` means you should call `POST /auth/refresh`.
Ids are strings. Dates are ISO strings.

## Auth (existing)
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /auth/otp/request | `{phone}` | `200`. Step 1 of login and sign up |
| POST | /auth/register | `{name, phone, age, otp}` | `201 {user, access_token, refresh_token}`. phone: 10 digit Indian mobile (saved as +91XXXXXXXXXX); age: 13 to 120. 409 if the number has an account |
| POST | /auth/login | `{phone, otp}` | `200`, same shape. 401 wrong OTP, 404 no account (show sign up) |

**OTP is simulated**: always `1234` for every number (no SMS provider). Demo login: phone `1234567890`, OTP `1234` (after `npm run seed:demo`).
| POST | /auth/refresh | `{refresh_token}` | new tokens |
| GET | /auth/me | – | `{user}` |
| PATCH | /auth/me | `{name?, age?}` | `{user}`: caregiver edits own name or age (phone stays) |

## Patients
| Method | Path | Body / query | Returns |
|---|---|---|---|
| POST | /patients | `{name*, dob, sex: male/female/other, relation: "father", knownConditions[], allergies[], noKnownAllergies, bloodGroup}` | `201 {patient}` |
| GET | /patients | – | `{patients[]}`. Patients you own **and** patients whose family you were added to |
| GET / PATCH | /patients/:id | any of the fields above | `{patient}`. Helpers can edit the profile too |

Patient: `{id, name, dob, sex, relation, knownConditions[], allergies[], noKnownAllergies, bloodGroup, role, createdAt}`.
`bloodGroup`: `A+ A- B+ B- AB+ AB- O+ O-` or `null` (send `""` or `null` to clear). `role`: `owner` or `helper` for the caller.

## Family (Flow-Review F3-3)
The owner adds helpers (e.g. the patient's wife who is with him). **Helpers can see and add records, edit the profile and share.** Only the owner can delete records and change the family list (403 for helpers). Anyone else gets 404, as before.

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | /patients/:id/family | – | `{family[{userId, name, phone, role: owner/helper, relation, city, addedAt, isYou}]}`. Owner first |
| POST | /patients/:id/family | `{phone*, relation, city}` | `201 {member}`. Owner only. The helper must have signed up already (404 otherwise). 409 if already added |
| DELETE | /patients/:id/family/:userId | – | `204`. Owner only |

## Sharing history (Flow-Review F3-3)
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | /patients/:id/share-log | – | `{events[{id, action, detail, by:{id, name}, text, at}]}`. Newest first, last 50 |
| POST | /patients/:id/share-log | `{action*, detail, sessionId}` | `201 {event}` |

`action`: `link_created` (logged by the server when a share link is made), `qr_shown`, `whatsapp_sent`, `pdf_sent`, `doctor_mode_opened`, `other`.
`text` is ready to show, e.g. "Doctor Mode opened by Lakshmi". `detail` (max 200) is shown in brackets; never put a full phone number in it, mask it like `+91 ••••• 4410`.

## Care sessions (one patient, one specialist visit)
| Method | Path | Body / query | Returns |
|---|---|---|---|
| POST | /sessions | `{patientId*, specialty: "cardiology" | "diabetes" | "general", doctorName, appointmentAt}` | `201 {session, gaps[]}`. The checklist is created from the specialty template |
| GET | /sessions?patientId= | – | `{sessions[]}` |
| GET | /sessions/:id | – | `{session, counts:{documents, facts, pendingVerification}}` |
| PATCH | /sessions/:id | `{doctorName, appointmentAt, status, specialty}` | `{session}`. A new specialty rebuilds the checklist (caregiver answers kept) |
| GET | /sessions/:id/checklist | – | `{checklist[]}` |
| PATCH | /sessions/:id/checklist/:key | `{status: pending/found/missing/skipped, reason}` | `{item, gaps[]}`. The caregiver's answer, e.g. "skip echo". It is kept until set back to pending |
| GET | /sessions/:id/gaps | – | `{gaps[], checklist[]}`. Re-runs the rules |

`session.status` moves through collecting → ready (after the summary) → shared (after a link is created).

Checklist item: `{key, label, required, status, manual, reason, prompt, documentIds[]}`. **`prompt` is the sentence the voice assistant should say** when the item is missing.
Cardiology keys: `medications, lipid_profile, ecg, echo, blood_pressure, hba1c` (only if diabetic), `kidney_function, discharge_summaries, allergies`.
Gap: `{key, label, required, reason, prompt}`.

## Documents (scan / PDF upload)
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /sessions/:id/documents | **multipart**: `file*` (jpeg/png/webp/heic/pdf, ≤15MB), optional `kind`, `source: scan/pdf/digital`, `providerName`, `providerType: hospital/lab/clinic/pharmacy/other`, `docDate`, and the record details `recordId` (max 64), `page` (0-999), `category` (max 50), `doctorName` (max 100), `note` (max 500) | `202 {document}` with `status: "processing"` (`"uploaded"` for bills) |
| GET | /sessions/:id/documents | – | `{documents[]}`. **Poll every 2–3s** until no document is `processing` |
| GET | /documents/:id | – | `{document, facts[]}` |
| GET | /documents/:id/file | – | the original file (for the viewer) |
| POST | /documents/:id/reextract | – | `202`. Retries a `failed` document |
| DELETE | /documents/:id | – | `204`. Owner only (403 for helpers) |

Document: `{id, kind: prescription/lab_report/discharge_summary/imaging/bill/other, source, provider:{name,type}, docDate, recordId, page, category, doctorName, note, addedBy:{id, name}, file:{name,mime,size}, status: uploaded/processing/extracted/failed, error, factCount}`

**One record = several files.** Upload each photo/PDF of one record with the same `recordId` (made by the app, e.g. `rec-1733400000000`) and `page` 0, 1, 2… Group by `recordId` to show it as one record. The folder is `provider.name` › `doctorName`.
**Auto category**: leave out `category` (and/or `doctorName`) and the AI fills them in when it reads the file: category is one of `Heart, Brain & Nerves, Lungs, Bones & Joints, Kidney, Diabetes, Blood tests, General`. Poll the document list until `status` is `extracted`. A value the caregiver sent is never overwritten.
**Bills**: send `kind: bill`. Bills are filed but never sent for extraction (no made-up medical facts).

## Facts (extracted details) and verification
| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | /sessions/:id/facts?type=&verification=&documentId= | – | `{facts[]}` |
| PATCH | /facts/:id | `{verification: confirmed/rejected/pending}` **or** `{editedData: {dose: "1000 mg"}}` (marks it edited) | `{fact, gaps[]}` |
| POST | /sessions/:id/facts/bulk-verify | `{ids[]}` or `{all: true}` (all pending), `verification` (default confirmed) | `{updated, gaps[]}` |
| POST | /sessions/:id/facts | `{type*, data:{name*, ...}, date, note}` | `201 {fact, gaps[]}`. For something the caregiver *said*, e.g. "his BP was 138/86 yesterday". Auto-confirmed |

Fact: `{id, documentId, type, data, originalData, date, confidence (0–1), source:{page, snippet, by: extraction/caregiver}, verification}`
Types: `medication, diagnosis, lab_result, procedure, allergy, vital, admission, followup`.
`data` fields: `name` (always), `dose, frequency, route, value, unit, refRange, flag (high/low/normal), notes`.
Show `source.snippet` and a link to the document on the verify screen. That is the "each detail keeps its source" story.

## History and summary
| Method | Path | Returns |
|---|---|---|
| GET | /sessions/:id/history | Everything not rejected (see shape below) |
| POST | /sessions/:id/summary | `{summary:{text, generatedAt}}`. Uses **verified facts only**. Returns 409 if nothing is verified yet |

History shape:
```
{ patient, session, summary,
  diagnoses[{name, date, provider}], allergies[], admissions[], procedures[], followups[],
  medications[{name, dose, frequency, lastSeen, provider, status:'current', hasConflict, sources[], history[{dose, frequency, provider, date, status, note}]}],   // current only
  pastMedications[{...same fields, status:'stopped'|'not_continued', stoppedOn, stoppedBy, statusNote}],
  medicationConflicts[{name, variants[{dose, frequency, provider, date}], message}],   // only different providers, current medicine, no stated dose change
  labs[{name, latest:{value, unit, flag, refRange, date, provider}, trend[]}],
  vitals[], timeline[{date, events[{type, title, detail, provider, documentId, verification}]}],
  gaps[], providers[{name, type}], documents[], counts }
```

## Sharing with the clinician
| Method | Path | Auth | Returns |
|---|---|---|---|
| POST | /sessions/:id/share | yes | `201 {token, url, expiresAt}`. `ttlHours` defaults to 48 (max 168). **Render `url` as a QR code** |
| GET | /sessions/:id/share | yes | `{shares[{url, active, views, lastViewedAt}]}` |
| DELETE | /share/:token | yes | `204` (revoke) |
| GET | /share/:token | **public** | history (verified facts only) + `disclaimer` + `share.expiresAt`. Returns `410` if expired or revoked |
| GET | /share/:token/documents/:docId/file | **public** | the original document |

Web clinician page (admin-panel): route `/s/:token` calls `GET {API}/share/:token`.

## AI service contract (backend calls these)
Set `AI_SERVICE_URL` (and optionally `AI_SERVICE_KEY`, sent as `X-Service-Key`) in the backend `.env`.
**If `AI_SERVICE_URL` is empty, the backend uses built-in mock extraction**, so mobile and web can work before the AI service is ready.

`POST /v1/extract` takes multipart `file` (image or PDF) plus optional `kind`, `providerName`, `providerType`, with a 120s timeout:
```json
{ "kind": "lab_report",
  "provider": { "name": "Precision Diagnostics Lab", "type": "lab" },
  "docDate": "2026-10-02",
  "facts": [
    { "type": "lab_result",
      "data": { "name": "LDL cholesterol", "value": "162", "unit": "mg/dL", "refRange": "<100", "flag": "high" },
      "date": "2026-10-02", "confidence": 0.95,
      "source": { "page": 1, "snippet": "LDL Cholesterol 162 mg/dL" } } ] }
```
`POST /v1/summarize` takes JSON `{patient, specialty, facts[{type, data, date}], history}` and returns `{ "text": "..." }`.
Keep the summary factual and short (for a clinician), with no advice or diagnosis.

## Agent tools (AI service calls the backend, forwarding the caregiver's Bearer token)
`get_session` GET /sessions/:id · `get_gaps` GET /sessions/:id/gaps · `update_checklist_item` PATCH /sessions/:id/checklist/:key ·
`list_documents` GET /sessions/:id/documents · `list_pending_facts` GET /sessions/:id/facts?verification=pending ·
`verify_fact` PATCH /facts/:id · `verify_all` POST /sessions/:id/facts/bulk-verify `{all:true}` ·
`add_fact` POST /sessions/:id/facts · `get_history` GET /sessions/:id/history · `create_share_link` POST /sessions/:id/share
