"""
Phase 1: 데이터 전처리 스크립트
- 재정자주도 xlsx 9개 파일 병합
- 보건의료 CSV에서 2016-2024 필터링
- 두 데이터를 자치단체명 기준 조인
- public/data/merged.json, public/data/download.csv 생성
"""

import pandas as pd
import json
import os
import glob
import re

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FISCAL_DIR = os.path.join(BASE_DIR, "data", "raw", "fiscal-autonomy")
HEALTH_CSV = os.path.join(BASE_DIR, "data", "raw", "health-budget", "local-health-budget-ratio.csv")
OUT_DIR = os.path.join(BASE_DIR, "public", "data")
os.makedirs(OUT_DIR, exist_ok=True)

# ── 성/시 약어 → 공식 광역 명칭 매핑 ──────────────────────────────────────────
PROVINCE_PREFIX_MAP = {
    "서울": "서울특별시",
    "부산": "부산광역시",
    "대구": "대구광역시",
    "인천": "인천광역시",
    "광주": "광주광역시",
    "대전": "대전광역시",
    "울산": "울산광역시",
    "세종": "세종특별자치시",
    "경기": "경기도",
    "강원": "강원특별자치도",
    "충북": "충청북도",
    "충남": "충청남도",
    "전북": "전북특별자치도",
    "전남": "전라남도",
    "경북": "경상북도",
    "경남": "경상남도",
    "제주": "제주특별자치도",
}

# 구 명칭 → 신 명칭 (CSV 기준)
PROVINCE_ALIAS = {
    "강원도": "강원특별자치도",
    "전라북도": "전북특별자치도",
}


def parse_fiscal_name(name: str):
    """
    xlsx 자치단체명(예: '서울종로구', '경남본청')을
    (province_full, local_name, is_metro) 로 파싱.
    """
    for prefix, full_prov in PROVINCE_PREFIX_MAP.items():
        if name.startswith(prefix):
            rest = name[len(prefix):]
            if rest == "본청":
                return full_prov, full_prov, True
            else:
                return full_prov, rest, False
    return None, name, False


def load_fiscal_data():
    """xlsx 파일 9개를 읽어 통합 DataFrame 반환."""
    xlsx_files = sorted(glob.glob(os.path.join(FISCAL_DIR, "*.xlsx")))
    if not xlsx_files:
        raise FileNotFoundError(f"xlsx 파일을 찾을 수 없습니다: {FISCAL_DIR}")

    frames = []
    for fpath in xlsx_files:
        # 파일명에서 연도 추출 (FY2016 ...)
        m = re.search(r"FY(\d{4})", os.path.basename(fpath))
        if not m:
            print(f"[WARN] 연도 파싱 실패: {fpath}")
            continue
        year = int(m.group(1))

        df = pd.read_excel(fpath, sheet_name="데이터", header=None)
        # 행 0: 단위 설명, 행 1: 컬럼명, 행 2: (A)(B)(C) 설명 → 데이터는 row 3~
        data = df.iloc[3:].copy()
        data.columns = ["자치단체", "자체수입", "자주재원", "예산규모", "재정자주도"]
        data = data.dropna(subset=["자치단체", "재정자주도"])
        data["year"] = year
        frames.append(data)
        print(f"[OK] FY{year}: {len(data)}개 자치단체")

    combined = pd.concat(frames, ignore_index=True)
    combined["자치단체"] = combined["자치단체"].astype(str).str.strip()
    combined["재정자주도"] = pd.to_numeric(combined["재정자주도"], errors="coerce")

    # province / local_name 파싱
    parsed = combined["자치단체"].apply(lambda n: pd.Series(parse_fiscal_name(n),
                                                             index=["province", "local_name", "is_metro"]))
    combined = pd.concat([combined, parsed], axis=1)

    print(f"\n[INFO] 재정자주도 통합: {len(combined)}행 (연도×자치단체)")
    unmatched = combined[combined["province"].isna()]["자치단체"].unique()
    if len(unmatched):
        print(f"[WARN] province 파싱 실패: {unmatched}")

    return combined


def load_health_data():
    """보건의료 CSV 로드 및 2016-2024 필터링."""
    df = pd.read_csv(HEALTH_CSV)
    df = df[df["year"].between(2016, 2024)].copy()

    # 광역 province 명칭 통일
    df["province"] = df["province"].replace(PROVINCE_ALIAS)
    df["local_government"] = df["local_government"].replace(PROVINCE_ALIAS)

    print(f"[INFO] 보건의료 데이터: {len(df)}행 (2016-2024)")
    return df


def build_join_key(fiscal_df, health_df):
    """
    조인 키 생성:
    - 광역: fiscal province == health local_government
    - 기초: fiscal province == health province AND fiscal local_name == health local_government
    """
    # 광역 join
    fiscal_metro = fiscal_df[fiscal_df["is_metro"]].copy()
    fiscal_metro["join_key"] = fiscal_metro["province"]

    health_metro = health_df[health_df["local_government_type"] == "광역자치단체"].copy()
    health_metro["join_key"] = health_metro["local_government"]

    # 기초 join
    fiscal_basic = fiscal_df[~fiscal_df["is_metro"]].copy()
    fiscal_basic["join_key"] = fiscal_basic["province"] + "||" + fiscal_basic["local_name"]

    health_basic = health_df[health_df["local_government_type"] == "기초자치단체"].copy()
    health_basic["join_key"] = health_basic["province"] + "||" + health_basic["local_government"]

    return fiscal_metro, health_metro, fiscal_basic, health_basic


def main():
    fiscal = load_fiscal_data()
    health = load_health_data()

    fm, hm, fb, hb = build_join_key(fiscal, health)

    # ── 광역 조인 ──────────────────────────────────────────────────────────────
    merged_metro = fm.merge(
        hm[["year", "join_key", "province", "local_government",
            "local_government_type", "health_expenditure", "health_budget_ratio_pct"]],
        on=["year", "join_key"],
        how="inner",
        suffixes=("_f", "_h"),
    )

    # ── 기초 조인 ──────────────────────────────────────────────────────────────
    merged_basic = fb.merge(
        hb[["year", "join_key", "province", "local_government",
            "local_government_type", "health_expenditure", "health_budget_ratio_pct"]],
        on=["year", "join_key"],
        how="inner",
        suffixes=("_f", "_h"),
    )

    merged = pd.concat([merged_metro, merged_basic], ignore_index=True)

    # 컬럼 정리
    for col in ["province_f", "province_h"]:
        if col in merged.columns:
            merged.rename(columns={col: "province"}, inplace=True)
            break

    keep_cols = [
        "year", "province", "local_name", "local_government", "local_government_type",
        "자체수입", "자주재원", "예산규모", "재정자주도",
        "health_expenditure", "health_budget_ratio_pct",
    ]
    merged = merged[[c for c in keep_cols if c in merged.columns]]
    merged = merged.sort_values(["year", "province", "local_name"]).reset_index(drop=True)

    print(f"\n[INFO] 조인 결과: {len(merged)}행")

    # ── 미매칭 리포트 ──────────────────────────────────────────────────────────
    fiscal_keys_all = set(zip(fiscal["year"], fiscal["join_key"] if "join_key" in fiscal.columns else []))
    fiscal_all_keys = set(
        zip(
            pd.concat([fm, fb])["year"],
            pd.concat([fm, fb])["join_key"],
        )
    )
    merged_keys = set(zip(merged["year"], merged["local_government"]))

    unmatched_fiscal = (
        pd.concat([fm, fb])[
            ~pd.concat([fm, fb]).apply(
                lambda r: (r["year"], r["join_key"]) in
                set(zip(pd.concat([merged_metro, merged_basic]).get("year", pd.Series()),
                        pd.concat([merged_metro, merged_basic]).get("join_key", pd.Series()))),
                axis=1,
            )
        ]["자치단체"].unique()
    )
    if len(unmatched_fiscal) > 0:
        print(f"[WARN] 재정자주도 미매칭 {len(unmatched_fiscal)}개: {unmatched_fiscal[:20]}")

    # ── 출력 ──────────────────────────────────────────────────────────────────
    # JSON
    json_path = os.path.join(OUT_DIR, "merged.json")
    records = merged.to_dict(orient="records")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=2)
    print(f"\n[SAVED] {json_path} ({len(records)}개)")

    # CSV
    csv_path = os.path.join(OUT_DIR, "download.csv")
    merged.to_csv(csv_path, index=False, encoding="utf-8-sig")
    print(f"[SAVED] {csv_path}")


if __name__ == "__main__":
    main()
