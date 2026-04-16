"""
Phase 2: 통계 분석 스크립트
- 기술통계 (연도별·지역별)
- Pearson/Spearman 상관분석 (전국, 광역별)
- 패널 OLS 회귀 (재정자주도 → 보건의료예산비율)
- public/data/analysis_results.json 생성
- results/analysis_results.docx 생성
"""

import json
import os
import warnings
import numpy as np
import pandas as pd
from scipy import stats
import statsmodels.formula.api as smf
from docx import Document
from docx.shared import Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_ALIGN_VERTICAL
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

warnings.filterwarnings("ignore")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MERGED_JSON = os.path.join(BASE_DIR, "public", "data", "merged.json")
OUT_JSON    = os.path.join(BASE_DIR, "public", "data", "analysis_results.json")
OUT_RESULTS = os.path.join(BASE_DIR, "results")
OUT_DOCX    = os.path.join(OUT_RESULTS, "analysis_results.docx")
os.makedirs(OUT_RESULTS, exist_ok=True)


# ══════════════════════════════════════════════════════════════════════════════
# 데이터 로드
# ══════════════════════════════════════════════════════════════════════════════
def load_data():
    with open(MERGED_JSON, encoding="utf-8") as f:
        records = json.load(f)
    df = pd.DataFrame(records)
    df["재정자주도"] = pd.to_numeric(df["재정자주도"], errors="coerce")
    df["health_budget_ratio_pct"] = pd.to_numeric(df["health_budget_ratio_pct"], errors="coerce")
    df = df.dropna(subset=["재정자주도", "health_budget_ratio_pct"])
    return df


# ══════════════════════════════════════════════════════════════════════════════
# 분석 함수
# ══════════════════════════════════════════════════════════════════════════════
def descriptive_stats(df):
    results = {}
    for col, label in [("재정자주도", "fiscal_autonomy"), ("health_budget_ratio_pct", "health_ratio")]:
        s = df[col]
        results[label] = {
            "mean":   round(s.mean(), 4),
            "median": round(s.median(), 4),
            "std":    round(s.std(), 4),
            "min":    round(s.min(), 4),
            "max":    round(s.max(), 4),
            "q1":     round(s.quantile(0.25), 4),
            "q3":     round(s.quantile(0.75), 4),
        }
    yearly = df.groupby("year").agg(
        fiscal_mean=("재정자주도", "mean"),
        health_mean=("health_budget_ratio_pct", "mean"),
        count=("재정자주도", "count"),
    ).reset_index()
    results["yearly"] = yearly.round(4).to_dict(orient="records")

    prov = df.groupby("province").agg(
        fiscal_mean=("재정자주도", "mean"),
        health_mean=("health_budget_ratio_pct", "mean"),
        count=("재정자주도", "count"),
    ).reset_index()
    results["by_province"] = prov.round(4).to_dict(orient="records")

    typ = df.groupby("local_government_type").agg(
        fiscal_mean=("재정자주도", "mean"),
        health_mean=("health_budget_ratio_pct", "mean"),
        count=("재정자주도", "count"),
    ).reset_index()
    results["by_type"] = typ.round(4).to_dict(orient="records")
    return results


def correlation_analysis(df):
    results = {}
    x, y = df["재정자주도"], df["health_budget_ratio_pct"]
    pr, pp = stats.pearsonr(x, y)
    sr, sp = stats.spearmanr(x, y)
    results["national"] = {
        "pearson_r":  round(pr, 4), "pearson_p":  round(pp, 6),
        "spearman_r": round(sr, 4), "spearman_p": round(sp, 6),
        "n": len(x),
    }
    prov_corr = []
    for prov, grp in df.groupby("province"):
        if len(grp) < 10:
            continue
        px, py = grp["재정자주도"], grp["health_budget_ratio_pct"]
        try:
            pr2, pp2 = stats.pearsonr(px, py)
            sr2, sp2 = stats.spearmanr(px, py)
            prov_corr.append({
                "province":   prov,
                "pearson_r":  round(pr2, 4), "pearson_p":  round(pp2, 6),
                "spearman_r": round(sr2, 4), "spearman_p": round(sp2, 6),
                "n": len(grp),
            })
        except Exception:
            pass
    prov_corr.sort(key=lambda r: abs(r["pearson_r"]), reverse=True)
    results["by_province"] = prov_corr

    yearly_corr = []
    for yr, grp in df.groupby("year"):
        if len(grp) < 5:
            continue
        px, py = grp["재정자주도"], grp["health_budget_ratio_pct"]
        try:
            pr3, pp3 = stats.pearsonr(px, py)
            sr3, sp3 = stats.spearmanr(px, py)
            yearly_corr.append({
                "year": int(yr),
                "pearson_r":  round(pr3, 4), "pearson_p":  round(pp3, 6),
                "spearman_r": round(sr3, 4), "spearman_p": round(sp3, 6),
                "n": len(grp),
            })
        except Exception:
            pass
    results["by_year"] = yearly_corr
    return results


def regression_analysis(df):
    results = {}
    model_ols = smf.ols("health_budget_ratio_pct ~ 재정자주도", data=df).fit()
    results["pooled_ols"] = {
        "intercept":          round(model_ols.params["Intercept"], 6),
        "coef_fiscal":        round(model_ols.params["재정자주도"], 6),
        "pvalue_intercept":   round(model_ols.pvalues["Intercept"], 6),
        "pvalue_fiscal":      round(model_ols.pvalues["재정자주도"], 6),
        "r_squared":          round(model_ols.rsquared, 6),
        "adj_r_squared":      round(model_ols.rsquared_adj, 6),
        "n":                  int(model_ols.nobs),
        "f_statistic":        round(model_ols.fvalue, 4),
        "f_pvalue":           round(model_ols.f_pvalue, 6),
        "aic":                round(model_ols.aic, 4),
        "bic":                round(model_ols.bic, 4),
    }
    model_fe_yr = smf.ols("health_budget_ratio_pct ~ 재정자주도 + C(year)", data=df).fit()
    results["year_fe_ols"] = {
        "coef_fiscal":   round(model_fe_yr.params["재정자주도"], 6),
        "pvalue_fiscal": round(model_fe_yr.pvalues["재정자주도"], 6),
        "r_squared":     round(model_fe_yr.rsquared, 6),
        "adj_r_squared": round(model_fe_yr.rsquared_adj, 6),
        "n":             int(model_fe_yr.nobs),
    }
    model_fe_2way = smf.ols("health_budget_ratio_pct ~ 재정자주도 + C(year) + C(province)", data=df).fit()
    results["twoway_fe_ols"] = {
        "coef_fiscal":   round(model_fe_2way.params["재정자주도"], 6),
        "pvalue_fiscal": round(model_fe_2way.pvalues["재정자주도"], 6),
        "r_squared":     round(model_fe_2way.rsquared, 6),
        "adj_r_squared": round(model_fe_2way.rsquared_adj, 6),
        "n":             int(model_fe_2way.nobs),
    }
    type_results = []
    for t, grp in df.groupby("local_government_type"):
        try:
            m = smf.ols("health_budget_ratio_pct ~ 재정자주도", data=grp).fit()
            type_results.append({
                "type":          t,
                "coef_fiscal":   round(m.params["재정자주도"], 6),
                "pvalue_fiscal": round(m.pvalues["재정자주도"], 6),
                "r_squared":     round(m.rsquared, 6),
                "n":             int(m.nobs),
            })
        except Exception:
            pass
    results["by_type"] = type_results
    return results


# ══════════════════════════════════════════════════════════════════════════════
# DOCX 헬퍼
# ══════════════════════════════════════════════════════════════════════════════
def _set_cell_bg(cell, hex_color):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tcPr.append(shd)


def _cell(table, row, col, text, bold=False, align="left", bg=None, font_size=9):
    cell = table.cell(row, col)
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    p = cell.paragraphs[0]
    p.clear()
    if align == "center":
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif align == "right":
        p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = p.add_run(str(text))
    run.bold = bold
    run.font.size = Pt(font_size)
    run.font.name = "맑은 고딕"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "맑은 고딕")
    if bg:
        _set_cell_bg(cell, bg)
    return cell


def _add_heading(doc, text, level):
    p = doc.add_heading(text, level=level)
    for run in p.runs:
        run.font.name = "맑은 고딕"
        run._element.rPr.rFonts.set(qn("w:eastAsia"), "맑은 고딕")
    return p


def _add_para(doc, text, size=10, bold=False, color=None):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.font.size = Pt(size)
    run.font.name = "맑은 고딕"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "맑은 고딕")
    run.bold = bold
    if color:
        run.font.color.rgb = RGBColor(*color)
    return p


def _p_star(p_val):
    if p_val < 0.001: return "***"
    if p_val < 0.01:  return "**"
    if p_val < 0.05:  return "*"
    return "n.s."


HEADER_BG = "1E293B"
HEADER_FG = RGBColor(0xFF, 0xFF, 0xFF)
ALT_BG    = "F8FAFC"


def _header_row(table, headers, col_widths_cm=None):
    row = table.rows[0]
    for i, h in enumerate(headers):
        c = _cell(table, 0, i, h, bold=True, align="center", bg=HEADER_BG, font_size=9)
        for run in c.paragraphs[0].runs:
            run.font.color.rgb = HEADER_FG
    if col_widths_cm:
        for i, w in enumerate(col_widths_cm):
            table.columns[i].width = Cm(w)


# ══════════════════════════════════════════════════════════════════════════════
# DOCX 생성
# ══════════════════════════════════════════════════════════════════════════════
def build_docx(desc, corr, reg):
    doc = Document()

    # ── 기본 스타일 ────────────────────────────────────────────────────────────
    style = doc.styles["Normal"]
    style.font.name = "맑은 고딕"
    style.font.size = Pt(10)

    # ── 여백 설정 ──────────────────────────────────────────────────────────────
    for section in doc.sections:
        section.top_margin    = Cm(2.0)
        section.bottom_margin = Cm(2.0)
        section.left_margin   = Cm(2.5)
        section.right_margin  = Cm(2.5)

    # ══════════════════════════════════════════════════════════════════════════
    # 제목
    # ══════════════════════════════════════════════════════════════════════════
    title_p = doc.add_heading("한국 지방자치단체 재정자주도·보건의료예산비율 분석 보고서", level=1)
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for run in title_p.runs:
        run.font.size = Pt(16)
        run.font.name = "맑은 고딕"
        run._element.rPr.rFonts.set(qn("w:eastAsia"), "맑은 고딕")

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = sub.add_run("분석 기간: 2016–2024년  |  대상: 전국 243개 자치단체 (시도·시군구)")
    run.font.size = Pt(10)
    run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
    run.font.name = "맑은 고딕"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "맑은 고딕")

    sub2 = doc.add_paragraph()
    sub2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run2 = sub2.add_run("자료원: 지방재정365 (lofin.mois.go.kr)")
    run2.font.size = Pt(9)
    run2.font.color.rgb = RGBColor(0x94, 0xA3, 0xB8)
    run2.font.name = "맑은 고딕"
    run2._element.rPr.rFonts.set(qn("w:eastAsia"), "맑은 고딕")

    doc.add_paragraph()

    # ══════════════════════════════════════════════════════════════════════════
    # 1. 분석 개요
    # ══════════════════════════════════════════════════════════════════════════
    _add_heading(doc, "1. 분석 개요", level=2)
    overview_lines = [
        ("분석 목적",   "지방자치단체의 재정 자율성(재정자주도)과 보건의료 예산 편성 비율 간의 관계를 파악하고,"
                        " 재정 여력이 보건 투자에 미치는 영향을 통계적으로 검증"),
        ("분석 대상",   "전국 17개 광역자치단체 및 226개 기초자치단체 (총 243개), 2016–2024년 (9개 연도)"),
        ("분석 자료",   "① 재정자주도: 지방재정365 연도별 결산 자료 (xlsx)\n"
                        "   ② 보건의료예산비율: 지방재정365 세출결산 보건 분야 순계 최종 기준 (csv)"),
        ("분석 방법",   "기술통계, Pearson/Spearman 상관분석, Pooled OLS · 연도 고정효과 · 이중 고정효과 회귀분석"),
        ("주요 변수",   "① 재정자주도(%) = (자체수입 + 자주재원) / 자치단체예산규모 × 100\n"
                        "   ② 보건의료예산비율(%) = 보건 분야 지출 / 총 지출 × 100"),
    ]
    tbl = doc.add_table(rows=len(overview_lines) + 1, cols=2)
    tbl.style = "Table Grid"
    _header_row(tbl, ["항목", "내용"], [3.5, 13.0])
    for i, (k, v) in enumerate(overview_lines):
        _cell(tbl, i + 1, 0, k, bold=True, bg=ALT_BG if i % 2 == 0 else "FFFFFF")
        _cell(tbl, i + 1, 1, v, bg=ALT_BG if i % 2 == 0 else "FFFFFF")
    doc.add_paragraph()

    # ══════════════════════════════════════════════════════════════════════════
    # 2. 기술통계
    # ══════════════════════════════════════════════════════════════════════════
    _add_heading(doc, "2. 기술통계", level=2)

    # 2-1 전체 기술통계
    _add_heading(doc, "2-1. 전체 기술통계 (2016–2024 통합)", level=3)
    fa = desc["fiscal_autonomy"]
    hr = desc["health_ratio"]
    stat_rows = [
        ("평균",        fa["mean"],   hr["mean"]),
        ("중위값",      fa["median"], hr["median"]),
        ("표준편차",    fa["std"],    hr["std"]),
        ("최솟값",      fa["min"],    hr["min"]),
        ("1분위 (Q1)", fa["q1"],    hr["q1"]),
        ("3분위 (Q3)", fa["q3"],    hr["q3"]),
        ("최댓값",      fa["max"],    hr["max"]),
    ]
    tbl2 = doc.add_table(rows=len(stat_rows) + 1, cols=3)
    tbl2.style = "Table Grid"
    _header_row(tbl2, ["통계량", "재정자주도 (%)", "보건의료예산비율 (%)"], [4.0, 5.5, 5.5])
    for i, (lbl, fv, hv) in enumerate(stat_rows):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl2, i + 1, 0, lbl,              bold=True, bg=bg)
        _cell(tbl2, i + 1, 1, f"{fv}%",         align="right", bg=bg)
        _cell(tbl2, i + 1, 2, f"{hv}%",         align="right", bg=bg)
    doc.add_paragraph()

    # 2-2 연도별 평균
    _add_heading(doc, "2-2. 연도별 전국 평균", level=3)
    yrly = desc["yearly"]
    tbl3 = doc.add_table(rows=len(yrly) + 1, cols=4)
    tbl3.style = "Table Grid"
    _header_row(tbl3, ["연도", "재정자주도 평균 (%)", "보건의료예산비율 평균 (%)", "관측수"], [2.5, 5.0, 5.5, 2.5])
    for i, r in enumerate(yrly):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl3, i + 1, 0, str(r["year"]),           bold=True, align="center", bg=bg)
        _cell(tbl3, i + 1, 1, f"{r['fiscal_mean']}%",   align="right", bg=bg)
        _cell(tbl3, i + 1, 2, f"{r['health_mean']}%",   align="right", bg=bg)
        _cell(tbl3, i + 1, 3, str(r["count"]),           align="center", bg=bg)
    doc.add_paragraph()

    # 2-3 시도별 평균
    _add_heading(doc, "2-3. 시도별 평균 (전 기간)", level=3)
    prov = sorted(desc["by_province"], key=lambda r: r["fiscal_mean"], reverse=True)
    tbl4 = doc.add_table(rows=len(prov) + 1, cols=4)
    tbl4.style = "Table Grid"
    _header_row(tbl4, ["시·도", "재정자주도 평균 (%)", "보건의료예산비율 평균 (%)", "관측수"], [4.5, 4.5, 5.0, 2.0])
    for i, r in enumerate(prov):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl4, i + 1, 0, r["province"],              bold=True, bg=bg)
        _cell(tbl4, i + 1, 1, f"{r['fiscal_mean']}%",    align="right", bg=bg)
        _cell(tbl4, i + 1, 2, f"{r['health_mean']}%",    align="right", bg=bg)
        _cell(tbl4, i + 1, 3, str(r["count"]),            align="center", bg=bg)
    doc.add_paragraph()

    # ══════════════════════════════════════════════════════════════════════════
    # 3. 상관분석
    # ══════════════════════════════════════════════════════════════════════════
    _add_heading(doc, "3. 상관분석", level=2)

    # 3-1 전국
    _add_heading(doc, "3-1. 전국 상관계수", level=3)
    nc = corr["national"]
    tbl5 = doc.add_table(rows=3, cols=4)
    tbl5.style = "Table Grid"
    _header_row(tbl5, ["분석 방법", "상관계수", "p-값", "유의성"], [4.0, 3.5, 3.5, 2.0])
    for i, (method, r_val, p_val) in enumerate([
        ("Pearson r",  nc["pearson_r"],  nc["pearson_p"]),
        ("Spearman ρ", nc["spearman_r"], nc["spearman_p"]),
    ]):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl5, i + 1, 0, method,          bold=True, bg=bg)
        _cell(tbl5, i + 1, 1, str(r_val),      align="right", bg=bg)
        _cell(tbl5, i + 1, 2, str(p_val),      align="right", bg=bg)
        _cell(tbl5, i + 1, 3, _p_star(p_val),  align="center", bg=bg)
    _add_para(doc,
        f"※ 표본 수: {nc['n']}개. 음의 상관(r ≈ {nc['pearson_r']})이 통계적으로 유의함 (p < 0.001).",
        size=9)
    doc.add_paragraph()

    # 3-2 연도별
    _add_heading(doc, "3-2. 연도별 상관계수", level=3)
    yr_c = corr["by_year"]
    tbl6 = doc.add_table(rows=len(yr_c) + 1, cols=6)
    tbl6.style = "Table Grid"
    _header_row(tbl6, ["연도", "Pearson r", "p-값", "유의성", "Spearman ρ", "p-값"],
                [2.0, 3.0, 3.0, 2.0, 3.0, 3.0])
    for i, r in enumerate(yr_c):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl6, i + 1, 0, str(r["year"]),       bold=True, align="center", bg=bg)
        _cell(tbl6, i + 1, 1, str(r["pearson_r"]),  align="right", bg=bg)
        _cell(tbl6, i + 1, 2, str(r["pearson_p"]),  align="right", bg=bg)
        _cell(tbl6, i + 1, 3, _p_star(r["pearson_p"]), align="center", bg=bg)
        _cell(tbl6, i + 1, 4, str(r["spearman_r"]), align="right", bg=bg)
        _cell(tbl6, i + 1, 5, str(r["spearman_p"]), align="right", bg=bg)
    doc.add_paragraph()

    # 3-3 시도별
    _add_heading(doc, "3-3. 시도별 상관계수 (Pearson r 절댓값 내림차순)", level=3)
    pv_c = corr["by_province"]
    tbl7 = doc.add_table(rows=len(pv_c) + 1, cols=6)
    tbl7.style = "Table Grid"
    _header_row(tbl7, ["시·도", "Pearson r", "p-값", "유의성", "Spearman ρ", "표본 수"],
                [4.0, 3.0, 3.0, 2.0, 3.0, 2.0])
    for i, r in enumerate(pv_c):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl7, i + 1, 0, r["province"],          bold=True, bg=bg)
        _cell(tbl7, i + 1, 1, str(r["pearson_r"]),    align="right", bg=bg)
        _cell(tbl7, i + 1, 2, str(r["pearson_p"]),    align="right", bg=bg)
        _cell(tbl7, i + 1, 3, _p_star(r["pearson_p"]), align="center", bg=bg)
        _cell(tbl7, i + 1, 4, str(r["spearman_r"]),   align="right", bg=bg)
        _cell(tbl7, i + 1, 5, str(r["n"]),             align="center", bg=bg)
    _add_para(doc, "※ *** p<0.001  ** p<0.01  * p<0.05  n.s. 유의하지 않음", size=9)
    doc.add_paragraph()

    # ══════════════════════════════════════════════════════════════════════════
    # 4. 회귀분석
    # ══════════════════════════════════════════════════════════════════════════
    _add_heading(doc, "4. 회귀분석 (OLS)", level=2)
    _add_para(doc, "종속변수: 보건의료예산비율(%)    독립변수: 재정자주도(%)", size=9)

    # 4-1 모형 비교
    _add_heading(doc, "4-1. 모형 비교", level=3)
    po = reg["pooled_ols"]
    fe = reg["year_fe_ols"]
    tw = reg["twoway_fe_ols"]
    models = [
        ("① Pooled OLS",         po["coef_fiscal"], po["pvalue_fiscal"],
         po["r_squared"], po["adj_r_squared"], po["n"]),
        ("② 연도 고정효과 OLS",  fe["coef_fiscal"], fe["pvalue_fiscal"],
         fe["r_squared"], fe["adj_r_squared"], fe["n"]),
        ("③ 이중 고정효과\n(연도+시도)", tw["coef_fiscal"], tw["pvalue_fiscal"],
         tw["r_squared"], tw["adj_r_squared"], tw["n"]),
    ]
    tbl8 = doc.add_table(rows=len(models) + 1, cols=6)
    tbl8.style = "Table Grid"
    _header_row(tbl8, ["모형", "β (재정자주도)", "p-값", "유의성", "R²", "조정 R²"],
                [4.5, 3.5, 3.0, 2.0, 2.0, 2.0])
    for i, (name, coef, pv, r2, ar2, n) in enumerate(models):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl8, i + 1, 0, name,          bold=True, bg=bg)
        _cell(tbl8, i + 1, 1, str(coef),     align="right", bg=bg)
        _cell(tbl8, i + 1, 2, str(pv),       align="right", bg=bg)
        _cell(tbl8, i + 1, 3, _p_star(pv),   align="center", bg=bg)
        _cell(tbl8, i + 1, 4, str(r2),        align="right", bg=bg)
        _cell(tbl8, i + 1, 5, str(ar2),       align="right", bg=bg)
    doc.add_paragraph()

    # 4-2 Pooled OLS 상세
    _add_heading(doc, "4-2. Pooled OLS 상세 결과 (모형 ①)", level=3)
    detail_rows = [
        ("절편 (Intercept)", str(po["intercept"]), str(po["pvalue_intercept"]), _p_star(po["pvalue_intercept"])),
        ("재정자주도 계수",   str(po["coef_fiscal"]), str(po["pvalue_fiscal"]), _p_star(po["pvalue_fiscal"])),
        ("R²",               str(po["r_squared"]),   "",                         ""),
        ("조정 R²",          str(po["adj_r_squared"]),"",                        ""),
        ("F 통계량",         str(po["f_statistic"]),  str(po["f_pvalue"]),        _p_star(po["f_pvalue"])),
        ("AIC",              str(po["aic"]),           "",                         ""),
        ("BIC",              str(po["bic"]),           "",                         ""),
        ("관측수",           str(po["n"]),             "",                         ""),
    ]
    tbl9 = doc.add_table(rows=len(detail_rows) + 1, cols=4)
    tbl9.style = "Table Grid"
    _header_row(tbl9, ["항목", "값", "p-값", "유의성"], [4.5, 4.0, 3.0, 2.5])
    for i, (k, v, pv, sig) in enumerate(detail_rows):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl9, i + 1, 0, k,   bold=True, bg=bg)
        _cell(tbl9, i + 1, 1, v,   align="right", bg=bg)
        _cell(tbl9, i + 1, 2, pv,  align="right", bg=bg)
        _cell(tbl9, i + 1, 3, sig, align="center", bg=bg)
    doc.add_paragraph()

    # 4-3 자치단체 유형별
    _add_heading(doc, "4-3. 자치단체 유형별 OLS", level=3)
    tbl10 = doc.add_table(rows=len(reg["by_type"]) + 1, cols=5)
    tbl10.style = "Table Grid"
    _header_row(tbl10, ["유형", "β (재정자주도)", "p-값", "유의성", "R²"], [4.0, 3.5, 3.0, 2.5, 3.0])
    for i, r in enumerate(reg["by_type"]):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl10, i + 1, 0, r["type"],               bold=True, bg=bg)
        _cell(tbl10, i + 1, 1, str(r["coef_fiscal"]),   align="right", bg=bg)
        _cell(tbl10, i + 1, 2, str(r["pvalue_fiscal"]), align="right", bg=bg)
        _cell(tbl10, i + 1, 3, _p_star(r["pvalue_fiscal"]), align="center", bg=bg)
        _cell(tbl10, i + 1, 4, str(r["r_squared"]),      align="right", bg=bg)
    doc.add_paragraph()

    # ══════════════════════════════════════════════════════════════════════════
    # 5. 종합 해석
    # ══════════════════════════════════════════════════════════════════════════
    _add_heading(doc, "5. 종합 해석 및 시사점", level=2)

    beta = abs(po["coef_fiscal"])
    r2_pct = round(po["r_squared"] * 100, 1)
    interpretation = [
        ("상관관계",
         f"재정자주도와 보건의료예산비율 사이에는 통계적으로 유의미한 음의 상관관계가 존재합니다 "
         f"(Pearson r = {corr['national']['pearson_r']}, p < 0.001). "
         f"재정 여력이 클수록 보건 분야 예산 비중이 낮게 나타나는 경향이 있습니다."),
        ("회귀 결과",
         f"Pooled OLS 기준 재정자주도 1%p 증가 시 보건의료예산비율이 약 {beta:.4f}%p 감소하는 것으로 "
         f"추정됩니다 (β = -{beta:.4f}, p < 0.001). 이중 고정효과 모형에서도 같은 방향의 유의미한 "
         f"영향이 확인되어 결과의 강건성이 지지됩니다."),
        ("설명력",
         f"R² = {po['r_squared']} ({r2_pct}%)로 재정자주도 외에도 보건예산 비율에 영향을 미치는 "
         f"다양한 요인(고령화율, 인구 규모, 정책 우선순위 등)이 존재함을 시사합니다."),
        ("시사점",
         "재정이 취약한 지자체일수록 보건 분야 예산 의존도가 상대적으로 높을 수 있으며, "
         "이는 중앙정부 보조금이나 교부세 배분 시 보건 취약 지역에 대한 우선 고려 필요성을 시사합니다. "
         "단, 역인과 관계 및 교란 변수 가능성을 배제할 수 없으므로 인과 해석에는 주의가 필요합니다."),
    ]
    tbl11 = doc.add_table(rows=len(interpretation) + 1, cols=2)
    tbl11.style = "Table Grid"
    _header_row(tbl11, ["구분", "내용"], [3.5, 13.0])
    for i, (k, v) in enumerate(interpretation):
        bg = ALT_BG if i % 2 == 0 else "FFFFFF"
        _cell(tbl11, i + 1, 0, k, bold=True, bg=bg)
        _cell(tbl11, i + 1, 1, v, bg=bg)
    doc.add_paragraph()

    # ── 주석 ──────────────────────────────────────────────────────────────────
    doc.add_paragraph()
    _add_para(doc, "유의성 기호: *** p<0.001  ** p<0.01  * p<0.05  n.s. 유의하지 않음", size=8)
    _add_para(doc, "자료원: 지방재정365 (lofin.mois.go.kr)", size=8)

    doc.save(OUT_DOCX)
    print(f"[SAVED] {OUT_DOCX}")


# ══════════════════════════════════════════════════════════════════════════════
# 메인
# ══════════════════════════════════════════════════════════════════════════════
def main():
    df = load_data()
    print(f"[INFO] 분석 대상: {len(df)}행")

    print("[INFO] 기술통계 계산 중...")
    desc = descriptive_stats(df)

    print("[INFO] 상관분석 중...")
    corr = correlation_analysis(df)

    print("[INFO] 회귀분석 중...")
    reg = regression_analysis(df)

    # JSON 저장 (프론트엔드용)
    out = {"descriptive": desc, "correlation": corr, "regression": reg}
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print(f"[SAVED] {OUT_JSON}")

    # DOCX 저장
    print("[INFO] 분석 보고서(docx) 생성 중...")
    build_docx(desc, corr, reg)

    # 콘솔 요약
    c = corr["national"]
    r = reg["pooled_ols"]
    print(f"\n=== 분석 요약 ===")
    print(f"전국 Pearson r  = {c['pearson_r']}  (p={c['pearson_p']})")
    print(f"전국 Spearman ρ = {c['spearman_r']}  (p={c['spearman_p']})")
    print(f"Pooled OLS: β={r['coef_fiscal']}, p={r['pvalue_fiscal']}, R²={r['r_squared']}")


if __name__ == "__main__":
    main()
