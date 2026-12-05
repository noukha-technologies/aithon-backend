'use strict';

// Writes synthetic medical records (real, readable PDFs) for testing extraction and the demo.
//   node scripts/make-samples.js [outDir]     (default ./samples)
// Everything here is invented. No real patient data.

const fs = require('fs');
const path = require('path');

const PATIENT = 'Mr. Raman Krishnan   Age/Sex: 65 / M   UHID: SYN-000417';

const RECORDS = {
  'prescription-city-general-hospital.pdf': [
    ['CITY GENERAL HOSPITAL', 16], ['Department of General Medicine - Outpatient Prescription', 11],
    ['Date: 14-09-2026        Dr. A. Raghavan, MD (Gen Med)  Reg No. SYN-TN-55102', 10], [PATIENT, 10], ['', 10],
    ['Complaints: occasional giddiness, follow-up for BP and sugar', 10],
    ['Vitals: BP 150/94 mmHg   Pulse 82/min   Wt 74 kg', 10],
    ['Diagnosis: 1. Hypertension   2. Type 2 Diabetes Mellitus', 10], ['', 10],
    ['Rx', 12],
    ['1. Tab. Amlodipine 5 mg      1-0-0   once daily, after breakfast   x 30 days', 10],
    ['2. Tab. Metformin 500 mg     1-0-1   twice daily, after food       x 30 days', 10],
    ['3. Tab. Aspirin 75 mg        0-1-0   once daily, after lunch       x 30 days', 10], ['', 10],
    ['Advice: low salt diet, walk 30 min daily. Review after 1 month with FBS, PPBS, HbA1c.', 10],
    ['', 10], ['SYNTHETIC SAMPLE RECORD - NOT A REAL PATIENT', 8],
  ],
  'lab-report-precision-diagnostics.pdf': [
    ['PRECISION DIAGNOSTICS LABORATORY', 16], ['NABL-style sample report - Biochemistry', 11],
    ['Collected: 02-10-2026 08:10   Reported: 02-10-2026 14:30   Ref: Dr. A. Raghavan', 10], [PATIENT, 10], ['', 10],
    ['LIPID PROFILE (fasting)            Result     Unit     Biological ref. interval', 10],
    ['Total Cholesterol                    238       mg/dL    < 200', 10],
    ['LDL Cholesterol (direct)             162  H    mg/dL    < 100', 10],
    ['HDL Cholesterol                       38  L    mg/dL    > 40', 10],
    ['Triglycerides                        210  H    mg/dL    < 150', 10], ['', 10],
    ['RENAL FUNCTION', 10],
    ['Serum Creatinine                     1.1       mg/dL    0.7 - 1.3', 10],
    ['Blood Urea                            32       mg/dL    15 - 40', 10], ['', 10],
    ['GLYCAEMIC', 10],
    ['Fasting Blood Sugar                  148  H    mg/dL    70 - 100', 10],
    ['', 10], ['Verified by: Dr. S. Lakshmi, MD (Biochemistry)', 10],
    ['SYNTHETIC SAMPLE RECORD - NOT A REAL PATIENT', 8],
  ],
  'discharge-summary-lakeview-hospital.pdf': [
    ['LAKEVIEW HEART & MULTISPECIALITY HOSPITAL', 15], ['DISCHARGE SUMMARY - Department of Cardiology', 11],
    [PATIENT, 10], ['Date of admission: 18-03-2026     Date of discharge: 21-03-2026', 10],
    ['Consultant: Dr. V. Subramanian, DM (Cardiology)', 10], ['', 10],
    ['Final diagnosis: Unstable angina. Systemic hypertension. Type 2 diabetes mellitus.', 10], ['', 10],
    ['Presenting complaint: retrosternal chest pain on exertion for 2 days.', 10],
    ['Investigations: ECG - ST depression in V4-V6. Troponin I negative x2.', 10],
    ['2D Echo (19-03-2026): LVEF 50%, mild LV hypertrophy, no regional wall motion abnormality.', 10],
    ['Allergy: Sulpha drugs (skin rash).', 10], ['', 10],
    ['Course: managed medically, pain free from day 2. Advised elective coronary angiogram.', 10], ['', 10],
    ['Medicines at discharge:', 10],
    ['1. Tab. Atorvastatin 40 mg    0-0-1   at night', 10],
    ['2. Tab. Amlodipine 10 mg      1-0-0   once daily', 10],
    ['3. Tab. Clopidogrel 75 mg     0-1-0   once daily', 10],
    ['4. Tab. Metformin 500 mg      1-0-1   twice daily', 10], ['', 10],
    ['Follow-up: Cardiology OPD after 6 weeks with lipid profile.', 10],
    ['', 10], ['SYNTHETIC SAMPLE RECORD - NOT A REAL PATIENT', 8],
  ],
};

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

// Minimal single-page PDF with Helvetica text.
function pdf(lines) {
  let y = 800;
  const ops = lines.map(([text, size]) => {
    const op = `BT /F1 ${size} Tf 50 ${y} Td (${esc(text)}) Tj ET`;
    y -= size + 8;
    return op;
  }).join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(ops)} >>\nstream\n${ops}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const outDir = path.resolve(process.argv[2] || 'samples');
fs.mkdirSync(outDir, { recursive: true });
for (const [name, lines] of Object.entries(RECORDS)) {
  fs.writeFileSync(path.join(outDir, name), pdf(lines));
  console.log(`wrote ${path.join(outDir, name)}`);
}
