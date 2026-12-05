"""Synthetic medical records for the CareBridge demo: Lakshmi Devi (Type 2 diabetes), Dec 2023 - Dec 2026.

Everything here is invented: patient, providers, doctors, IDs and values. Every page says DEMO / SYNTHETIC.
Writes one image per record (scanned-paper JPGs and digital PNGs) into ../../samples/lakshmi-devi/.

    uv run --with pillow python scripts/demo-data/make_lakshmi_records.py
"""
from __future__ import annotations

import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parents[2] / "samples" / "lakshmi-devi"
FONTS = Path("C:/Windows/Fonts")
W, H = 1240, 1754  # A4 at 150 dpi

def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / name), size)

SANS, SANS_B = "arial.ttf", "arialbd.ttf"
SERIF, SERIF_B = "times.ttf", "timesbd.ttf"
HAND = "segoepr.ttf"  # handwriting-style, still readable
MONO = "consola.ttf"

PATIENT = {"name": "Mrs. Lakshmi Devi", "dob": "10-08-1972", "sex": "F", "phone": "85085 08508",
           "address": "14, Demo Nagar, Peelamedu, Coimbatore 641004"}
DISCLAIMER = "SYNTHETIC DEMO RECORD - FICTIONAL PATIENT AND PROVIDER - NOT FOR CLINICAL USE"

PROVIDERS = {
    "A": {"name": "GREENFIELD MULTISPECIALITY HOSPITAL (DEMO)", "short": "Greenfield Multispeciality Hospital",
          "type": "hospital", "addr": "Demo Road, Gandhipuram, Coimbatore 641012  |  Ph: 0422-000-0000 (demo)",
          "dept": "Department of General Medicine", "doctor": "Dr. Anitha Raman (DEMO)",
          "qual": "MBBS, MD (General Medicine)  Reg. No. DEMO-REG-1101", "uhid": "GMH-DEMO-230412", "color": (24, 92, 140)},
    "B": {"name": "SUGARWISE DIABETES CLINIC (DEMO)", "short": "SugarWise Diabetes Clinic",
          "type": "clinic", "addr": "2nd Floor, Demo Towers, RS Puram, Coimbatore 641002  |  Ph: 0422-111-1111 (demo)",
          "dept": "Diabetes & Endocrine Care", "doctor": "Dr. Vikram Sethu (DEMO)",
          "qual": "MBBS, MD, DM (Endocrinology)  Reg. No. DEMO-REG-2207", "uhid": "SWD-DEMO-1187", "color": (16, 120, 96)},
    "C": {"name": "CLEARPATH DIAGNOSTICS LABORATORY (DEMO)", "short": "ClearPath Diagnostics Laboratory",
          "type": "lab", "addr": "Demo Complex, Avinashi Road, Coimbatore 641018  |  Ph: 0422-222-2222 (demo)",
          "dept": "Clinical Biochemistry & Pathology", "doctor": "Dr. Priya Nathan (DEMO)",
          "qual": "MBBS, MD (Pathology)  Reg. No. DEMO-REG-3315", "uhid": "CPD-DEMO-77341", "color": (120, 40, 110)},
}

def age_on(date: str) -> int:
    y, m, d = map(int, date.split("-"))
    return y - 1972 - (1 if (m, d) < (8, 10) else 0)

def dmy(date: str) -> str:
    y, m, d = date.split("-")
    return f"{d}/{m}/{y}"

# ----------------------------------------------------------------- drawing helpers

class Page:
    def __init__(self, provider: str, digital: bool):
        self.p = PROVIDERS[provider]
        self.digital = digital
        self.img = Image.new("RGB", (W, H), "white")
        self.d = ImageDraw.Draw(self.img)
        self.y = 60

    def text(self, x, y, s, f, fill=(20, 20, 20)):
        self.d.text((x, y), s, font=f, fill=fill)

    def header(self, title: str):
        c = self.p["color"] if self.digital else (30, 30, 30)
        if self.digital:
            self.d.rectangle([0, 0, W, 150], fill=c)
            fg = "white"
        else:
            fg = c
            self.d.line([60, 152, W - 60, 152], fill=c, width=3)
        # fictional emblem: a plain cross in a circle
        cx, cy = 115, 75
        self.d.ellipse([cx - 45, cy - 45, cx + 45, cy + 45], outline=fg, width=4)
        self.d.rectangle([cx - 8, cy - 28, cx + 8, cy + 28], fill=fg)
        self.d.rectangle([cx - 28, cy - 8, cx + 28, cy + 8], fill=fg)
        self.text(185, 28, self.p["name"], font(SANS_B if self.digital else SERIF_B, 38), fg)
        self.text(185, 80, self.p["addr"], font(SANS, 20), fg)
        self.text(185, 110, self.p["dept"], font(SANS_B, 22), fg)
        self.y = 175
        tf = font(SANS_B, 30)
        tw = self.d.textlength(title, font=tf)
        self.text((W - tw) / 2, self.y, title, tf)
        self.y += 55

    def patient_block(self, date: str, extra: list[tuple[str, str]] | None = None):
        f, fb = font(SANS, 22), font(SANS_B, 22)
        rows = [("Patient Name", PATIENT["name"]), ("Age / Sex", f"{age_on(date)} Years / Female"),
                ("Patient ID", self.p["uhid"]), ("Date", dmy(date)), ("Mobile", PATIENT["phone"]),
                ("Consultant" if self.p["type"] != "lab" else "Ref. by", extra_ref(self.p))] + (extra or [])
        top = self.y
        self.d.rectangle([60, top - 10, W - 60, top + 34 * math.ceil(len(rows) / 2) + 10], outline=(150, 150, 150), width=2)
        for i, (k, v) in enumerate(rows):
            x = 80 if i % 2 == 0 else 660
            yy = top + 34 * (i // 2)
            self.text(x, yy, f"{k}:", fb)
            self.text(x + 175, yy, v, f)
        self.y = top + 34 * math.ceil(len(rows) / 2) + 40

    def line(self, s, f=None, gap=34, x=80, fill=(20, 20, 20)):
        self.text(x, self.y, s, f or font(SANS, 24), fill)
        self.y += gap

    def hand(self, s, size=30, gap=50, x=110, ink=(20, 40, 120)):
        jitter = random.randint(-3, 3)
        self.text(x + jitter, self.y, s, font(HAND, size), ink)
        self.y += gap

    def table(self, rows: list[tuple[str, str, str, str, str]], title: str | None = None):
        if title:
            self.line(title, font(SANS_B, 25), 42)
        cols = [80, 560, 760, 900]
        hf, rf, bf = font(SANS_B, 22), font(SANS, 22), font(SANS_B, 22)
        self.d.rectangle([60, self.y - 6, W - 60, self.y + 30], fill=(235, 235, 235))
        for x, h in zip(cols, ["Test", "Result", "Unit", "Biological Ref. Interval"]):
            self.text(x, self.y, h, hf)
        self.y += 42
        for test, value, unit, ref, flag in rows:
            self.text(cols[0], self.y, test, rf)
            self.text(cols[1], self.y, f"{value} {flag}".strip(), bf if flag else rf)
            self.text(cols[2], self.y, unit, rf)
            self.text(cols[3], self.y, ref, rf)
            self.d.line([60, self.y + 32, W - 60, self.y + 32], fill=(225, 225, 225))
            self.y += 40
        self.y += 18

    def stamp(self, x, y, label):
        layer = Image.new("RGBA", (300, 300), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ink = (40, 70, 170, 150) if self.p["type"] != "lab" else (170, 40, 60, 150)
        ld.ellipse([20, 20, 280, 280], outline=ink, width=6)
        ld.ellipse([45, 45, 255, 255], outline=ink, width=3)
        for i, s in enumerate(["DEMO STAMP", label, "FICTIONAL"]):
            f = font(SANS_B, 26 if i != 1 else 22)
            tw = ld.textlength(s, font=f)
            ld.text((150 - tw / 2, 105 + i * 34), s, font=f, fill=ink)
        layer = layer.rotate(random.randint(-25, 25), resample=Image.BICUBIC)
        self.img.paste(layer, (x, y), layer)

    def signature(self, y=None):
        y = y or max(self.y + 30, H - 330)
        self.text(800, y, self.p["doctor"].replace(" (DEMO)", ""), font("segoesc.ttf", 34), (20, 40, 120))
        self.d.line([780, y + 55, W - 80, y + 55], fill=(60, 60, 60), width=2)
        self.text(780, y + 62, self.p["doctor"], font(SANS_B, 20))
        self.text(780, y + 88, self.p["qual"], font(SANS, 16))
        self.stamp(470, y - 60, self.p["short"].split()[0].upper())

    def footer(self):
        f = font(SANS_B, 20)
        tw = self.d.textlength(DISCLAIMER, font=f)
        self.d.rectangle([0, H - 60, W, H], fill=(250, 235, 120))
        self.text((W - tw) / 2, H - 45, DISCLAIMER, f, (90, 60, 0))

    def watermark(self):
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        f = font(SANS_B, 130)
        s = "DEMO RECORD"
        tw = ld.textlength(s, font=f)
        ld.text(((W - tw) / 2, H / 2 - 70), s, font=f, fill=(200, 0, 0, 22))
        layer = layer.rotate(30, resample=Image.BICUBIC)
        self.img.paste(layer, (0, 0), layer)

    def finish(self, path: Path):
        self.watermark()
        self.footer()
        img = self.img
        if not self.digital:  # scanned-paper look: warm paper, slight tilt, noise and blur
            paper = Image.new("RGB", (W, H), (246, 241, 226))
            img = Image.blend(img, paper, 0.18)
            noise = Image.effect_noise((W, H), 18).convert("RGB")
            img = Image.blend(img, noise, 0.06)
            img = img.rotate(random.uniform(-1.4, 1.4), resample=Image.BICUBIC, expand=False, fillcolor=(236, 232, 220))
            img = img.filter(ImageFilter.GaussianBlur(0.6))
            img.save(path, "JPEG", quality=72)
        else:
            img.save(path, "PNG", optimize=True)

def extra_ref(p) -> str:
    return "Dr. Vikram Sethu (DEMO)" if p["type"] == "lab" else p["doctor"]

# ----------------------------------------------------------------- the records

RECORDS: list[dict] = []

def record(file, provider, date, kind, category, digital, build, summary):
    RECORDS.append({"file": file, "provider": provider, "date": date, "kind": kind,
                    "category": category, "digital": digital, "build": build, "summary": summary})

def lab_report(date, sections, sample_no, remark=None):
    def build(pg: Page):
        pg.header("LABORATORY REPORT")
        pg.patient_block(date, [("Sample No.", sample_no), ("Collected", f"{dmy(date)} 08:15")])
        for title, rows in sections:
            pg.table(rows, title)
        if remark:
            pg.line("Remarks: " + remark, font(SANS, 21), 32)
        pg.line("Method: HbA1c by HPLC (NGSP certified); glucose by GOD-POD; eGFR by CKD-EPI 2021.", font(SANS, 18), 28,
                fill=(90, 90, 90))
        pg.line("-- End of report --", font(SANS_B, 20), 30, x=520)
        pg.signature()
    return build

HBA1C = "HbA1c (Glycated Haemoglobin)"
def hba1c(v): return (HBA1C, f"{v}", "%", "< 5.7 (non-diabetic)", "H")
def fbs(v): return ("Fasting Blood Glucose", str(v), "mg/dL", "70 - 100", "H" if v > 100 else "")
def ppbs(v): return ("Post-prandial Blood Glucose (2 hr)", str(v), "mg/dL", "< 140", "H" if v >= 140 else "")
def lipid(tc, ldl, hdl, tg):
    return [("Total Cholesterol", str(tc), "mg/dL", "< 200", "H" if tc >= 200 else ""),
            ("LDL Cholesterol", str(ldl), "mg/dL", "< 100", "H" if ldl >= 100 else ""),
            ("HDL Cholesterol", str(hdl), "mg/dL", "> 50 (female)", "L" if hdl < 50 else ""),
            ("Triglycerides", str(tg), "mg/dL", "< 150", "H" if tg >= 150 else ""),
            ("VLDL Cholesterol", str(round(tg / 5)), "mg/dL", "< 30", "H" if tg / 5 >= 30 else "")]
def kft(cr, egfr, urea):
    return [("Serum Creatinine", f"{cr}", "mg/dL", "0.5 - 1.1", ""), ("eGFR (CKD-EPI 2021)", str(egfr), "mL/min/1.73m2", "> 90", "L" if egfr < 90 else ""),
            ("Blood Urea", str(urea), "mg/dL", "15 - 40", "")]

# ---- Provider C: ClearPath Diagnostics (7 reports)
record("lab_c_hba1c_glucose_2023_12.png", "C", "2023-12-06", "lab_report", "Diabetes", True,
       lab_report("2023-12-06", [("GLYCAEMIC PROFILE", [hba1c("8.2"), fbs(168), ppbs(246)])], "CP-DEMO-23-0912"),
       "HbA1c 8.2%, FBS 168, PPBS 246")
record("lab_c_hba1c_glucose_2024_06.png", "C", "2024-06-10", "lab_report", "Diabetes", True,
       lab_report("2024-06-10", [("GLYCAEMIC PROFILE", [hba1c("7.8"), fbs(152), ppbs(221)])], "CP-DEMO-24-0610"),
       "HbA1c 7.8%, FBS 152, PPBS 221")
record("lab_c_hba1c_lipid_profile_2024_12.png", "C", "2024-12-09", "lab_report", "Blood tests", True,
       lab_report("2024-12-09", [("GLYCAEMIC PROFILE", [hba1c("7.5"), fbs(141)]),
                                 ("LIPID PROFILE (12 hr fasting)", lipid(214, 138, 44, 172))], "CP-DEMO-24-1209"),
       "HbA1c 7.5%, FBS 141, lipid: TC 214, LDL 138, HDL 44, TG 172")
record("lab_c_hba1c_kidney_urine_albumin_2025_06.png", "C", "2025-06-09", "lab_report", "Blood tests", True,
       lab_report("2025-06-09", [("GLYCAEMIC PROFILE", [hba1c("7.2"), fbs(128), ppbs(182)]),
                                 ("KIDNEY FUNCTION TEST", kft("0.8", 88, 26)),
                                 ("URINE", [("Urine Albumin / Creatinine Ratio (ACR)", "18", "mg/g", "< 30", "")])],
                  "CP-DEMO-25-0609"),
       "HbA1c 7.2%, FBS 128, PPBS 182, creatinine 0.8, eGFR 88, urine ACR 18")
record("lab_c_hba1c_lipid_kidney_2025_12.png", "C", "2025-12-08", "lab_report", "Blood tests", True,
       lab_report("2025-12-08", [("GLYCAEMIC PROFILE", [hba1c("7.4"), fbs(134)]),
                                 ("LIPID PROFILE (12 hr fasting)", lipid(176, 104, 47, 148)),
                                 ("KIDNEY FUNCTION TEST", kft("0.8", 86, 28))], "CP-DEMO-25-1208"),
       "HbA1c 7.4%, LDL 104, HDL 47, TG 148, creatinine 0.8, eGFR 86")
record("lab_c_hba1c_urine_examination_2026_06.jpg", "C", "2026-06-08", "lab_report", "Blood tests", False,
       lab_report("2026-06-08", [("GLYCAEMIC PROFILE", [hba1c("7.1"), fbs(124)]),
                                 ("URINE ROUTINE EXAMINATION", [("Colour / Appearance", "Pale yellow / Clear", "", "", ""),
                                                                ("Urine Sugar", "Trace", "", "Nil", "H"),
                                                                ("Urine Protein", "Nil", "", "Nil", ""),
                                                                ("Pus cells", "1-2", "/hpf", "0 - 5", ""),
                                                                ("Urine Albumin / Creatinine Ratio (ACR)", "34", "mg/g", "< 30", "H")])],
                  "CP-DEMO-26-0608", remark="ACR mildly raised (30-300 mg/g range). Correlate clinically; repeat as advised by physician."),
       "HbA1c 7.1%, FBS 124, urine sugar trace, urine ACR 34 (raised)")
record("lab_c_hba1c_lipid_kidney_2026_12.png", "C", "2026-12-02", "lab_report", "Blood tests", True,
       lab_report("2026-12-02", [("GLYCAEMIC PROFILE", [hba1c("7.3"), fbs(131), ppbs(188)]),
                                 ("LIPID PROFILE (12 hr fasting)", lipid(168, 96, 49, 140)),
                                 ("KIDNEY FUNCTION TEST", kft("0.9", 79, 30))], "CP-DEMO-26-1202"),
       "HbA1c 7.3%, FBS 131, PPBS 188, LDL 96, HDL 49, creatinine 0.9, eGFR 79")

# ---- consultation sheets and prescription pads

def consult(date, title, printed: list[str], handwritten: list[str], extra=None):
    def build(pg: Page):
        pg.header(title)
        pg.patient_block(date, extra)
        for s in printed:
            pg.line(s, font(SANS_B, 24) if s.endswith(":") else font(SANS, 23), 36 if s else 18)
        if handwritten:
            pg.y += 6
            for s in handwritten:
                pg.hand(s, 27, 46)
        pg.signature()
    return build

def rx_pad(date, diagnosis, meds: list[str], advice: list[str], review: str):
    def build(pg: Page):
        pg.header("PRESCRIPTION")
        pg.patient_block(date)
        pg.hand(f"Dx: {diagnosis}", 30, 60)
        pg.text(80, pg.y, "Rx", font(SERIF_B, 70), (30, 30, 30))
        pg.y += 90
        for i, m in enumerate(meds, 1):
            pg.hand(f"{i}. {m}", 31, 58, x=130)
        pg.y += 10
        for a in advice:
            pg.hand(a, 26, 44)
        pg.hand(f"Review: {review}", 28, 50)
        pg.signature()
    return build

# ---- Provider A: Greenfield Multispeciality Hospital (5 records)
record("hospital_a_consultation_2023_12.jpg", "A", "2023-12-08", "other", "Diabetes", False,
       consult("2023-12-08", "OUTPATIENT CONSULTATION SHEET",
               ["Presenting complaints:", "Increased thirst and frequent urination for 3 months. Tiredness. No weight loss.",
                "", "Examination:", "Weight 68 kg   Height 156 cm   BMI 27.9   BP 132/84 mmHg   Pulse 78/min",
                "", "Investigations (ClearPath Diagnostics, 06/12/2023):",
                "HbA1c 8.2 %   Fasting glucose 168 mg/dL   Post-prandial glucose 246 mg/dL",
                "", "Diagnosis:", "Type 2 Diabetes Mellitus - newly diagnosed.", "", "Plan:"],
               ["Start Tab Metformin 500 mg twice daily after food.", "Diet - avoid sweets, white rice in small portions.",
                "Walk 30 min daily.  Review after 3 months with FBS / PPBS.", "Allergy history: not asked today."]),
       "Initial T2DM diagnosis; Metformin 500 mg BD started")
record("hospital_a_prescription_2023_12.jpg", "A", "2023-12-08", "prescription", "Diabetes", False,
       rx_pad("2023-12-08", "Type 2 Diabetes Mellitus (new)",
              ["Tab. Metformin 500 mg   1 - 0 - 1   after food  x 90 days"],
              ["Diabetic diet chart given. Daily walk."], "after 3 months with FBS, PPBS"),
       "Rx: Metformin 500 mg BD")
record("hospital_a_followup_2024_03.jpg", "A", "2024-03-15", "other", "Diabetes", False,
       consult("2024-03-15", "FOLLOW-UP CONSULTATION",
               ["Known case of Type 2 Diabetes Mellitus since 12/2023, on Tab Metformin 500 mg BD.", "",
                "Today:", "Weight 66 kg   BP 128/82 mmHg   Capillary blood glucose (fasting) 142 mg/dL",
                "Symptoms improved. Tolerating Metformin well.", "", "Plan:"],
               ["Continue Tab Metformin 500 mg 1-0-1.", "HbA1c, FBS, PPBS in June 2024, then review."]),
       "3-month follow-up; continue Metformin 500 mg BD")
record("hospital_a_prescription_2024_06.jpg", "A", "2024-06-14", "prescription", "Diabetes", False,
       rx_pad("2024-06-14", "T2DM - HbA1c 7.8% (10/06/24), FBS 152",
              ["Tab. Metformin 500 mg   1 - 0 - 1   after food (continue)",
               "Tab. Glimepiride 1 mg   1 - 0 - 0   before breakfast (NEW)"],
              ["Explained low-sugar symptoms; keep sugar/glucose handy."], "after 6 months with HbA1c + lipid profile"),
       "Rx: Metformin 500 mg BD continued; Glimepiride 1 mg OD added")
record("hospital_a_followup_referral_2024_12.jpg", "A", "2024-12-16", "other", "Diabetes", False,
       consult("2024-12-16", "FOLLOW-UP CONSULTATION & REFERRAL",
               ["Known T2DM since 12/2023. Current treatment: Tab Metformin 500 mg BD, Tab Glimepiride 1 mg OD.", "",
                "Reports (ClearPath Diagnostics, 09/12/2024):", "HbA1c 7.5 %   LDL cholesterol 138 mg/dL   Triglycerides 172 mg/dL",
                "", "Weight 65 kg   BP 130/80 mmHg", "", "Plan:"],
               ["Continue same medicines until specialist review.", "Referred to SugarWise Diabetes Clinic (Dr. Vikram Sethu)",
                "for diabetes and lipid management."]),
       "Follow-up; referral to SugarWise Diabetes Clinic")

# ---- Provider B: SugarWise Diabetes Clinic (6 records)
record("clinic_b_consultation_2025_01.png", "B", "2025-01-08", "other", "Diabetes", True,
       consult("2025-01-08", "DIABETES CLINIC - NEW PATIENT CONSULTATION",
               ["Referred by: Dr. Anitha Raman, Greenfield Multispeciality Hospital (16/12/2024).",
                "History: Type 2 Diabetes Mellitus since December 2023.", "",
                "Medicines on arrival:", "Tab Metformin 500 mg BD; Tab Glimepiride 1 mg OD (since 06/2024).", "",
                "Recent reports: HbA1c 7.5 % (09/12/2024); LDL 138 mg/dL; TG 172 mg/dL.",
                "Examination: Weight 65 kg  BMI 26.7  BP 130/80 mmHg. Foot exam: sensation normal.", "",
                "Observations:", "Glycaemic control improving but above the target set for her. LDL raised.", "",
                "Plan:", "1. Increase Tab Metformin to 1000 mg twice daily.", "2. Continue Tab Glimepiride 1 mg once daily.",
                "3. Start Tab Atorvastatin 10 mg at night.", "4. Dilated eye (retina) examination - please book; not done so far.",
                "", "Next review: July 2025 with HbA1c, kidney function and urine albumin (ACR)."], []),
       "Specialist first visit; Metformin increased to 1000 mg BD, Atorvastatin 10 mg started")
record("clinic_b_prescription_2025_01.jpg", "B", "2025-01-08", "prescription", "Diabetes", False,
       rx_pad("2025-01-08", "Type 2 DM, dyslipidaemia",
              ["Tab. Metformin 1000 mg   1 - 0 - 1   after food (dose increased)",
               "Tab. Glimepiride 1 mg     1 - 0 - 0   before breakfast",
               "Tab. Atorvastatin 10 mg  0 - 0 - 1   at night (NEW)"],
              ["Eye check-up (dilated fundus) - book appointment."], "July 2025 with HbA1c, KFT, urine ACR"),
       "Rx: Metformin 1000 mg BD, Glimepiride 1 mg OD, Atorvastatin 10 mg HS")
record("clinic_b_followup_2025_06.png", "B", "2025-06-12", "other", "Diabetes", True,
       consult("2025-06-12", "DIABETES CLINIC - FOLLOW-UP NOTE",
               ["Reports (ClearPath, 09/06/2025): HbA1c 7.2 %; FBS 128; creatinine 0.8; eGFR 88; urine ACR 18 mg/g.", "",
                "Interval history:", "Three episodes of low sugar in May 2025 (home glucometer 58-64 mg/dL, sweating, shaky),",
                "relieved with sugar. No hospital visit.", "", "Observations:",
                "Hypoglycaemia likely related to Glimepiride with the improved control.", "",
                "Plan:", "1. STOP Tab Glimepiride 1 mg (from 12/06/2025).", "2. Start Tab Sitagliptin 100 mg once daily.",
                "3. Continue Tab Metformin 1000 mg BD and Tab Atorvastatin 10 mg at night.",
                "4. Eye examination still pending - reminded.", "", "Next review: December 2025 with HbA1c, lipid profile, KFT."], []),
       "Hypoglycaemia episodes; Glimepiride stopped; Sitagliptin 100 mg started")
record("clinic_b_prescription_2025_06.jpg", "B", "2025-06-12", "prescription", "Diabetes", False,
       rx_pad("2025-06-12", "Type 2 DM - hypoglycaemia on Glimepiride",
              ["Tab. Metformin 1000 mg   1 - 0 - 1   after food",
               "Tab. Sitagliptin 100 mg   1 - 0 - 0   (NEW)",
               "Tab. Atorvastatin 10 mg  0 - 0 - 1   at night",
               "Tab. Glimepiride - STOP"],
              ["If sugar < 70: take 3 tsp sugar, recheck in 15 min."], "December 2025"),
       "Rx: Metformin 1000 mg BD, Sitagliptin 100 mg OD, Atorvastatin 10 mg HS; Glimepiride stopped")
record("clinic_b_followup_2025_12.png", "B", "2025-12-11", "other", "Diabetes", True,
       consult("2025-12-11", "DIABETES CLINIC - FOLLOW-UP NOTE",
               ["Reports (ClearPath, 08/12/2025): HbA1c 7.4 %; LDL 104; HDL 47; TG 148; creatinine 0.8; eGFR 86.", "",
                "Interval history: No low-sugar episodes since Glimepiride was stopped.",
                "Festival season - irregular diet in November.", "", "Observations:",
                "HbA1c slightly higher than June 2025. Lipids improved on Atorvastatin.", "",
                "Plan:", "Continue Tab Metformin 1000 mg BD, Tab Sitagliptin 100 mg OD, Tab Atorvastatin 10 mg HS.",
                "Diet counselling done. Eye examination: still not done - advised again.", "",
                "Next review: June 2026 with HbA1c and urine routine + ACR."], []),
       "Follow-up; HbA1c 7.4%; same medicines continued")
record("clinic_b_followup_2026_06.jpg", "B", "2026-06-11", "other", "Diabetes", False,
       consult("2026-06-11", "DIABETES CLINIC - FOLLOW-UP NOTE",
               ["Reports (ClearPath, 08/06/2026): HbA1c 7.1 %; FBS 124; urine ACR 34 mg/g (raised).",
                "BP 128/80 mmHg   Weight 64 kg", "", "Plan:"],
               ["Continue Metformin 1000 mg BD, Sitagliptin 100 mg OD,", "Atorvastatin 10 mg at night - no change.",
                "Repeat urine ACR in 3 months (Sept 2026) to confirm.", "Eye exam - still pending. Next review Dec 2026."]),
       "Follow-up; HbA1c 7.1%; urine ACR 34 - repeat advised; medicines unchanged")


def main():
    random.seed(17)
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = []
    for r in sorted(RECORDS, key=lambda r: (r["date"], r["file"])):
        pg = Page(r["provider"], r["digital"])
        r["build"](pg)
        pg.finish(OUT / r["file"])
        p = PROVIDERS[r["provider"]]
        manifest.append({"file": r["file"], "date": r["date"], "kind": r["kind"], "category": r["category"],
                         "providerName": p["short"], "providerType": p["type"],
                         "doctorName": p["doctor"].replace(" (DEMO)", ""), "source": "pdf" if r["digital"] else "scan",
                         "summary": r["summary"]})
        print(f"wrote {r['file']}")
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"{len(manifest)} records -> {OUT}")


if __name__ == "__main__":
    main()
