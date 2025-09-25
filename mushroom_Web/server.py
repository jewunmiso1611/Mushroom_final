# -*- coding: utf-8 -*-
"""
2-Stage 버섯 판별 FastAPI 서버 (이미지 자동 수집 기능 포함)
- Stage 1: 이진(버섯/비버섯)
- Stage 2: 종 분류 Top-K + 독성 헤드
- 신뢰도 80% 이상 이미지 자동 수집
"""
# ==============================
# 0) Imports (설치환경 호환)
# ==============================
import os, io, re, glob, json
from typing import List, Optional, Tuple

import torch
import torch.nn as nn
from PIL import Image, ImageOps
import pandas as pd

# torchvision은 가중치 다운로드가 막혀 있어도 동작하도록 방어
try:
    from torchvision import datasets, transforms, models
    try:
        from torchvision.models import ResNet50_Weights
    except Exception:  # 구버전 torchvision
        ResNet50_Weights = None  # fallback
except Exception as e:
    raise RuntimeError(
        "torchvision을 찾을 수 없습니다. 가상환경을 확인하고 `pip install torchvision`으로 설치하세요."
    ) from e

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from contextlib import asynccontextmanager

# ==============================
# 1) 설정 (경로/옵션만 수정)
# ==============================
# __file__은 현재 스크립트 파일의 경로를 나타냅니다.
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# [변경] 절대 경로 -> 상대 경로
RUNS_DIR   = os.path.join(BASE_DIR, "runs")               # 예: C:\프로젝트\runs
DATA_DIR   = os.path.join(BASE_DIR, "MushRoom_300")       # 예: C:\프로젝트\MushRoom_300
EXCEL      = os.path.join(BASE_DIR, "Mushroom_300.xlsx")  # 예: C:\프로젝트\Mushroom_300.xlsx

# [추가] 신뢰도 높은 이미지를 수집하여 저장할 폴더
COLLECTED_DATA_DIR = os.path.join(BASE_DIR, "collected_images")
os.makedirs(COLLECTED_DATA_DIR, exist_ok=True) # 서버 시작 시 폴더 자동 생성

# 메트릭 경로(프론트 시각화용)
METRICS_DIR          = os.path.join(RUNS_DIR, "metrics")
METRICS_JSON_STAGE1  = os.path.join(METRICS_DIR, "training_metrics_stage1.json")  # 이진
METRICS_JSON_STAGE2  = os.path.join(METRICS_DIR, "training_metrics_stage2.json")  # 종 분류

# 여러 best.pt 중 특정 키워드가 폴더명에 포함될 때만 선택하고 싶다면
BINARY_KEYWORD    = ""  # 예: "2025-09-16_12-43"
MULTITASK_KEYWORD = ""  # 예: "2025-09-16_16-32"

# 추론 옵션
IMG_SIZE = 224
USE_TTA  = True          # 좌우반전 TTA
THR      = 0.6           # 1차 버섯 판정 임계값(버섯일 확률)
TOX_THR  = 0.5           # 독성헤드 임계값
INVERT_SIGMOID = True    # 1-클래스(BCE) 모델에서 출력이 '비버섯'일 확률인 경우 True로 전환

# 장치
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

# CORS 허용 프론트엔드
CORS_ORIGINS = [
    "http://localhost:5173", "http://127.0.0.1:5173",  # Vite
    "http://localhost:3000", "http://127.0.0.1:3000",
    "http://localhost:3001", "http://127.0.0.1:3001",
]

# ==============================
# 2) 유틸
# ==============================
def latest_best(root: str, keyword: str = "") -> str:
    """root/**/best.pt 중 (keyword 포함시 필터) mtime 최신"""
    pattern = os.path.join(root, "**", "best.pt")
    paths = glob.glob(pattern, recursive=True)
    if keyword:
        paths = [p for p in paths if keyword in os.path.dirname(p)]
    if not paths:
        raise FileNotFoundError(f"[latest_best] best.pt 없음: {pattern} (keyword='{keyword}')")
    paths.sort(key=lambda p: os.path.getmtime(p), reverse=True)
    return paths[0]

def build_transform(img_size: int = 224):
    return transforms.Compose([
        transforms.Resize((img_size, img_size)),
        transforms.ToTensor(),
        transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
    ])

def _strip_module_prefix(sd: dict):
    """DataParallel 저장된 'module.' 프리픽스 제거"""
    out = {}
    for k, v in sd.items():
        out[k[7:] if k.startswith("module.") else k] = v
    return out

def _pick_state_dict(ckpt_obj):
    """{'model': sd} | {'state_dict': sd} | sd 단독 모두 허용"""
    if isinstance(ckpt_obj, dict):
        if "model" in ckpt_obj and isinstance(ckpt_obj["model"], dict):
            sd = ckpt_obj["model"]
        elif "state_dict" in ckpt_obj and isinstance(ckpt_obj["state_dict"], dict):
            sd = ckpt_obj["state_dict"]
        else:
            sd = ckpt_obj
    else:
        sd = ckpt_obj
    return _strip_module_prefix(sd)

def _safe_resnet50_default():
    """가중치 다운로드가 막힌 환경에서도 동작하도록 ResNet50 생성"""
    try:
        if ResNet50_Weights is not None:
            return models.resnet50(weights=ResNet50_Weights.DEFAULT)
        return models.resnet50(weights=None)
    except Exception:
        return models.resnet50(weights=None)

# ==============================
# 3) 모델 정의
# ==============================
def build_resnet50_head_from_sd(num_classes: int, sd: dict) -> nn.Module:
    """
    ckpt의 fc 구조에 맞춰 모델 fc를 구성:
      - 'fc.weight'      -> Linear
      - 'fc.1.weight'    -> Sequential(Dropout, Linear)
    """
    m = models.resnet50(weights=None)  # state_dict로 덮을 것이므로 None
    in_features = m.fc.in_features
    has_dropout_linear = any(k.startswith("fc.1.") for k in sd.keys())
    m.fc = nn.Sequential(nn.Dropout(0.3), nn.Linear(in_features, num_classes)) if has_dropout_linear \
           else nn.Linear(in_features, num_classes)
    return m.to(DEVICE)

class MultiTaskMushroomModel(nn.Module):
    """ResNet50 백본 + species/tox 헤드"""
    def __init__(self, num_species: int, dropout: float = 0.2):
        super().__init__()
        backbone = _safe_resnet50_default()
        in_ch = backbone.fc.in_features
        backbone.fc = nn.Identity()
        self.backbone = backbone
        self.dropout = nn.Dropout(dropout)
        self.species_head = nn.Linear(in_ch, num_species)
        self.toxicity_head = nn.Linear(in_ch, 1)
    def forward(self, x):
        f = self.backbone(x)
        f = self.dropout(f)
        return self.species_head(f), self.toxicity_head(f)

# ==============================
# 4) 엑셀 매핑
# ==============================
def _norm_key(s: str) -> str:
    s = str(s).strip()
    s = re.sub(r"\s+", " ", s)  # 공백류를 '스페이스 하나'로만 정규화 (언더바는 건드리지 않음)
    return s.lower()           # 소문자만 통일(표시는 원본 그대로)

def load_excel_maps(excel_path: str, class_names: List[str]):
    df = pd.read_excel(excel_path, sheet_name=0)

    # 컬럼 자동 매핑(이름 조금 달라도 매칭)
    col_scientific = next((c for c in df.columns if "학명" in c), "학명")
    col_korean     = next((c for c in df.columns if "표준국명" in c), "표준국명")
    col_common     = next((c for c in df.columns if "일반" in c), "일반적 이름")
    col_toxic      = next((c for c in df.columns if "독버섯" in c), "독버섯 여부")
    col_use        = next((c for c in df.columns if "용도" in c), "용도 분류")
    col_wiki       = next((c for c in df.columns if "위키" in c), "위키피디아 링크")
    col_desc       = next((c for c in df.columns if "설명" in c), "간단 설명")

    tox_map, wiki_map = {}, {}
    for _, row in df.iterrows():
        sp = str(row.get(col_scientific, "")).strip()
        if not sp or sp.lower() == "nan":
            continue
        key = _norm_key(sp)
        v = row.get(col_toxic, None)
        t = None
        if isinstance(v, str):
            vv = v.strip().lower()
            if vv in ("1","독","독버섯","poison","poisonous","toxic","yes","y","true"): t = 1
            elif vv in ("0","무독","식용","edible","safe","no","n","false"):       t = 0
        else:
            try:
                t = 1 if int(v) >= 1 else 0
            except Exception:
                t = None
        tox_map[key] = t
        wiki_map[key] = str(row.get(col_wiki, "")) if isinstance(row.get(col_wiki, ""), str) else ""

    species_to_tox  = {c: tox_map.get(_norm_key(c), None) for c in class_names}
    species_to_wiki = {c: wiki_map.get(_norm_key(c), "") for c in class_names}

    col_map = {
        "scientific": col_scientific, "korean": col_korean, "common": col_common,
        "toxic": col_toxic, "use": col_use, "wiki": col_wiki, "desc": col_desc
    }
    return df, species_to_tox, species_to_wiki, col_map

# ==============================
# 5) Pydantic 모델(응답 스키마)
# ==============================
class Stage1Result(BaseModel):
    is_mushroom: bool
    probability: float  # 0~1

class TopKItem(BaseModel):
    rank: int
    scientific_name: str
    korean_name: Optional[str] = None
    common_name: Optional[str] = None
    edible_note: Optional[str] = None
    use_type: Optional[str] = None
    probability_percent: float
    wikipedia_url: Optional[str] = None
    description: Optional[str] = None

class Stage2Result(BaseModel):
    toxicity_prob: float
    toxicity_label: str
    topk: List[TopKItem] = Field(default_factory=list)  # mutable 기본값 방지

class Predict2Stage(BaseModel):
    stage1: Stage1Result
    stage2: Optional[Stage2Result] = None

class MushroomInfo(BaseModel):
    scientific_name: str
    common_name: Optional[str] = None
    edible: Optional[str] = None
    description: Optional[str] = None
    wikipedia_url: Optional[str] = None
    image_url: Optional[str] = None

# ==============================
# 6) 전역(모델/클래스/엑셀) & lifespan
# ==============================
detector_model: Optional[nn.Module] = None
multitask_model: Optional[nn.Module] = None
mt_class_names: Optional[List[str]] = None
excel_df: Optional[pd.DataFrame] = None
excel_cols = None

# 초기화 상태 노출용
init_ok: bool = False
init_error: Optional[str] = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global detector_model, multitask_model, mt_class_names, excel_df, excel_cols, init_ok, init_error

    try:
        print("✅ 서버 초기화 시작")

        if not os.path.isdir(DATA_DIR):
            raise FileNotFoundError(f"DATA_DIR not found: {DATA_DIR}")

        base = datasets.ImageFolder(root=DATA_DIR)
        mt_class_names = base.classes

        if not os.path.isfile(EXCEL):
            raise FileNotFoundError(f"EXCEL not found: {EXCEL}")
        excel_df, species_to_tox, species_to_wiki, excel_cols = load_excel_maps(EXCEL, mt_class_names)

        # Detector 로드 (Stage1)
        det_ckpt = latest_best(os.path.join(RUNS_DIR, "binary"), keyword=BINARY_KEYWORD)
        sd_det = _pick_state_dict(torch.load(det_ckpt, map_location=DEVICE))
        fc_w = sd_det.get('fc.weight', None)
        fc1_w = sd_det.get('fc.1.weight', None)
        if fc_w is not None:
            out_dim = fc_w.shape[0]
        elif fc1_w is not None:
            out_dim = fc1_w.shape[0]
        else:
            raise RuntimeError("detector fc weight not found in checkpoint")
        detector_model = build_resnet50_head_from_sd(out_dim, sd_det)
        detector_model.load_state_dict(sd_det, strict=False)
        detector_model.eval()

        # Multitask 로드 (Stage2)
        mt_ckpt = latest_best(os.path.join(RUNS_DIR, "multitask"), keyword=MULTITASK_KEYWORD)
        sd_mt_raw = torch.load(mt_ckpt, map_location=DEVICE)
        sd_mt = sd_mt_raw.get("model", sd_mt_raw)  # {'model': state_dict} 또는 state_dict
        multitask_model = MultiTaskMushroomModel(num_species=len(mt_class_names)).to(DEVICE)
        multitask_model.load_state_dict(sd_mt, strict=False)
        multitask_model.eval()

        init_ok = True
        init_error = None
        print("✅ 모델 로드 완료")
    except Exception as e:
        init_ok = False
        init_error = str(e)
        print(f"❌ 초기화 실패: {init_error}")

    yield

    detector_model = None
    multitask_model = None
    mt_class_names = None
    excel_df = None
    excel_cols = None
    print("ℹ️ 서버 종료")

# ==============================
# 7) FastAPI 앱/미들웨어/정적
# ==============================
app = FastAPI(title="버섯 판별 API (2-Stage)", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 정적 이미지 (/images/학명/파일) - 폴더 없으면 스킵
if os.path.isdir(DATA_DIR):
    app.mount("/images", StaticFiles(directory=DATA_DIR), name="images")
else:
    print(f"[warn] DATA_DIR not found: {DATA_DIR} (skip /images mount)")

# 학습 곡선/체크포인트 서빙 (/runs/*)
if os.path.isdir(RUNS_DIR):
    app.mount("/runs", StaticFiles(directory=RUNS_DIR), name="runs")
else:
    print(f"[warn] RUNS_DIR not found: {RUNS_DIR} (skip /runs mount)")

TFM = build_transform(IMG_SIZE)

# ==============================
# 8) 엔드포인트
# ==============================
@app.get("/")
def root():
    return {"ok": True, "msg": "Mushroom 2-Stage API running."}

@app.get("/health")
def health():
    return {"ok": init_ok, "error": init_error}

@app.post("/predict", response_model=Predict2Stage)
async def predict(file: UploadFile = File(...), topk: int = 5):
    if detector_model is None or multitask_model is None or mt_class_names is None or excel_df is None:
        raise HTTPException(status_code=503, detail=f"서버 초기화 실패 또는 진행중: {init_error}")

    if file.content_type not in ("image/jpeg", "image/png"):
        raise HTTPException(status_code=400, detail="JPEG/PNG만 지원합니다.")

    # 이미지 데이터를 한 번만 읽어서 변수에 저장
    image_bytes = await file.read()
    
    try:
        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    except Exception:
        raise HTTPException(status_code=400, detail="이미지 파일을 열 수 없습니다.")

    # ---------- Stage 1 ----------
    x = TFM(image).unsqueeze(0).to(DEVICE)
    logits_det = detector_model(x)

    if logits_det.shape[1] == 1:
        p = torch.sigmoid(logits_det)[0, 0].item()
        p_mush = (1 - p) if INVERT_SIGMOID else p
    else:
        probs_det = torch.softmax(logits_det, dim=1)[0]
        idx_m = 0  # (필요시 detector ckpt에 classes 저장해 사용)
        p_mush = probs_det[idx_m].item()

    stage1 = Stage1Result(is_mushroom=bool(p_mush >= THR), probability=float(p_mush))
    if not stage1.is_mushroom:
        return Predict2Stage(stage1=stage1, stage2=None)

    # ---------- Stage 2 ----------
    batch = [TFM(image)]
    if USE_TTA:
        batch.append(TFM(ImageOps.mirror(image)))
    xb = torch.stack(batch).to(DEVICE)

    sp_logits, tox_logit = multitask_model(xb)
    sp_logits = sp_logits.sum(dim=0, keepdim=True)            # TTA 합산
    tox_prob = torch.sigmoid(tox_logit.mean(dim=0))[0].item()

    # 이미지 수집 로직에 사용될 확률(probs) 계산
    probs = torch.softmax(sp_logits[0], dim=0)
    top_indices = torch.topk(probs, k=min(topk, len(mt_class_names))).indices.tolist()

    # =============================================================
    # [핵심] 신뢰도 80% 이상 이미지 자동 수집 로직 (통합된 부분)
    # =============================================================
    try:
        # 1. 가장 확률이 높은 예측 결과(top-1)를 가져옵니다.
        #    .cpu()는 GPU 메모리에 있는 텐서를 CPU로 옮깁니다.
        #    .numpy()는 PyTorch 텐서를 NumPy 배열로 변환합니다.
        top_prediction_prob = probs.max().cpu().numpy()
        top_prediction_idx = probs.argmax().cpu().numpy()

        # 2. 신뢰도가 80% 이상인지 확인합니다.
        if top_prediction_prob >= 0.8:
            # 예측된 클래스(버섯)의 이름을 가져옵니다.
            top_prediction_name = mt_class_names[top_prediction_idx]
            
            # 해당 버섯 이름으로 된 폴더 경로를 만듭니다.
            target_dir = os.path.join(COLLECTED_DATA_DIR, top_prediction_name)
            # 폴더가 없으면 생성합니다.
            os.makedirs(target_dir, exist_ok=True)
            
            # 3. 안전한 파일명을 생성합니다. (예: "Agaricus bisporus" -> "Agaricus_bisporus_1.jpg")
            # 파일 이름에 포함될 수 없는 특수 문자를 제거합니다.
            safe_class_name = "".join(c for c in top_prediction_name if c.isalnum() or c in " .-_").rstrip().replace(" ", "_")
            # 파일 중복을 막기 위해 현재 폴더 안의 파일 개수를 세어 번호를 붙입니다.
            next_file_number = len(os.listdir(target_dir)) + 1
            # 원본 파일의 확장자(예: .jpg)를 가져옵니다.
            file_extension = os.path.splitext(file.filename)[1] if file.filename else '.jpg'
            
            new_filename = f"{safe_class_name}_{next_file_number}{file_extension}"
            save_path = os.path.join(target_dir, new_filename)
            
            # 4. 수집된 이미지를 서버에 파일로 저장합니다.
            #    image_bytes는 FastAPI의 UploadFile에서 미리 읽어온 원본 이미지 데이터입니다.
            with open(save_path, "wb") as buffer:
                buffer.write(image_bytes)
                
            print(f"✅ [데이터 수집] 신뢰도({top_prediction_prob:.2%}) 이미지를 저장했습니다: {save_path}")

    except Exception as e:
        # 이 로직에서 오류가 발생하더라도 전체 예측 흐름에 영향을 주지 않도록 예외 처리를 합니다.
        print(f"⚠️ [데이터 수집 실패] 이미지 저장 중 오류 발생: {e}")
    # =============================================================

    C = excel_cols
    rows: List[TopKItem] = []
    for rank, idx in enumerate(top_indices, 1):
        sp = mt_class_names[idx]
        sci = sp
        prob_pct = round(probs[idx].item() * 100.0, 2)

        hit = excel_df[excel_df[C["scientific"]].astype(str).str.strip().str.lower() == sci.lower()]
        if not hit.empty:
            row = hit.iloc[0]
            rows.append(TopKItem(
                rank=rank,
                scientific_name=sci,
                korean_name=str(row.get(C["korean"], "")) or None,
                common_name=str(row.get(C["common"], "")) or None,
                edible_note=str(row.get(C["toxic"], "")) or None,
                use_type=str(row.get(C["use"], "")) or None,
                probability_percent=prob_pct,
                wikipedia_url=str(row.get(C["wiki"], "")) or None,
                description=str(row.get(C["desc"], "")) or None,
            ))
        else:
            rows.append(TopKItem(
                rank=rank,
                scientific_name=sci,
                probability_percent=prob_pct
            ))

    stage2 = Stage2Result(
        toxicity_prob=float(tox_prob),
        toxicity_label="독(1)" if tox_prob >= TOX_THR else "식용/무독(0)",
        topk=rows,
    )
    return Predict2Stage(stage1=stage1, stage2=stage2)

@app.get("/info", response_model=List[MushroomInfo])
async def get_mushroom_info(query: Optional[str] = None):
    if excel_df is None:
        raise HTTPException(status_code=503, detail=f"서버 초기화 실패 또는 진행중: {init_error}")
    C = excel_cols

    if query:
        df = excel_df[
            excel_df[C["scientific"]].astype(str).str.contains(query, case=False, na=False) |
            excel_df[C["common"]].astype(str).str.contains(query, case=False, na=False)
        ]
    else:
        df = excel_df.head(100)

    results: List[MushroomInfo] = []
    for _, row in df.iterrows():
        scientific_name = str(row.get(C["scientific"], "")).strip()
        image_dir = os.path.join(DATA_DIR, scientific_name)
        image_url = None
        if os.path.isdir(image_dir):
            files = [f for f in os.listdir(image_dir) if f.lower().endswith((".jpg",".jpeg",".png"))]
            if files:
                image_url = f"/images/{scientific_name}/{files[0]}"
        results.append(MushroomInfo(
            scientific_name=scientific_name,
            common_name=str(row.get(C["common"], "")) or None,
            edible=str(row.get(C["toxic"], "")) or None,
            description=str(row.get(C["desc"], "")) or None,
            wikipedia_url=str(row.get(C["wiki"], "")) or None,
            image_url=image_url
        ))
    return results

# ===== 학습 지표 제공 (웹 프론트에서 그래프 표시용) =====
@app.get("/metrics")
def get_metrics(stage: int = 1):
    """
    /metrics?stage=1  -> runs/metrics/training_metrics_stage1.json
    /metrics?stage=2  -> runs/metrics/training_metrics_stage2.json
    """
    fname = "training_metrics_stage1.json" if stage == 1 else "training_metrics_stage2.json"
    path = os.path.join(METRICS_DIR, fname)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail=f"{fname} not found in {METRICS_DIR}")
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)

# 공통 파서
def _statistics_from_file(path: str):
    # 파일 없으면 기본값
    if not os.path.isfile(path):
        return {
            "status": "not_ready",
            "last_updated": None,
            "data_analysis": {"source_directory": "", "class_counts": {}},
            "model_evaluation": {
                "accuracy": 0.0,      # 0~1
                "auc": None,
                "classification_report": {},
                "confusion_matrix": [[0,0],[0,0]],
                "roc_png_url": None,
            }
        }

    try:
        with open(path, "r", encoding="utf-8") as f:
            m = json.load(f)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"metrics JSON parse error: {e}")

    hist = m.get("history", {}) or {}
    epochs = hist.get("epoch", []) or []
    idx = len(epochs) - 1

    val_acc_list = hist.get("val_acc") or []
    val_acc = float(val_acc_list[idx]) if idx >= 0 and len(val_acc_list) > idx else 0.0

    cm = m.get("confusion_matrix")
    if not (isinstance(cm, list) and len(cm) >= 1 and all(isinstance(r, list) for r in cm)):
        cm = [[0,0],[0,0]]

    report = m.get("classification_report") or {}

    # class_counts: 1) metrics에 이미 있으면 사용 2) 없으면 support 합으로 근사
    da = m.get("data_analysis") or {}
    class_counts = da.get("class_counts") or {}
    if not class_counts:
        approx = {}
        for k, v in report.items():
            if isinstance(v, dict) and "support" in v:
                try:
                    approx[k] = int(v["support"])
                except Exception:
                    pass
        class_counts = approx

    result = {
        "status": "ok",
        "last_updated": int(os.path.getmtime(path)),
        "data_analysis": {
            "source_directory": os.path.dirname(path),
            "class_counts": class_counts
        },
        "model_evaluation": {
            "accuracy": val_acc,
            "auc": m.get("auc", None),
            "classification_report": report,
            "confusion_matrix": cm,
            "roc_png_url": m.get("roc_png_url"),
        }
    }

    # Stage2에서 top-1/5를 저장해뒀다면 그대로 통과(없으면 무시)
    for k in ("top1_acc", "top5_acc"):
        if k in m:
            result["model_evaluation"][k] = m[k]

    return result

@app.get("/statistics")
def statistics(stage: int = 1):
    """
    /statistics?stage=1  -> 이진 분류 메트릭
    /statistics?stage=2  -> 종 분류 메트릭
    """
    path = METRICS_JSON_STAGE1 if stage == 1 else METRICS_JSON_STAGE2
    return _statistics_from_file(path)

@app.get("/statistics_all")
def statistics_all():
    """Stage1/Stage2 메트릭을 한 번에 반환"""
    s1 = _statistics_from_file(METRICS_JSON_STAGE1)
    s2 = _statistics_from_file(METRICS_JSON_STAGE2)
    return {"stage1": s1, "stage2": s2}