import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { ArrowLeft } from "lucide-react";

const API_BASE = (import.meta as any)?.env?.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
const DATA_URL_ALL = `${API_BASE}/statistics_all`;

const THEME_COLORS = {
  primary: "#6B4226",
  cardBorder: "#6B4226",
  textPrimary: "#6B4226",
};

type ChartData = { name: string; count: number };

interface DataAnalysis { class_counts: Record<string, number>; }
interface ModelEvaluation { confusion_matrix: number[][] }
interface AnalysisData { data_analysis: DataAnalysis; model_evaluation: ModelEvaluation; }
interface StatisticsAll { stage1: AnalysisData; stage2: AnalysisData; }

export default function DataDistributionPage() {
  const [all, setAll] = useState<StatisticsAll | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<1 | 2>(2);
  const [isLoading, setIsLoading] = useState(true);

  // URL ?stage=1|2 읽기
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const s = Number(q.get("stage"));
    if (s === 1 || s === 2) setStage(s);
  }, []);

  useEffect(() => {
    axios.get<StatisticsAll>(DATA_URL_ALL)
      .then(res => setAll(res.data))
      .catch(() => setError("분석 데이터 로딩 실패! /statistics_all 및 CORS(5173) 설정 확인"))
      .finally(() => setIsLoading(false));
  }, []);

  const stageData = stage === 1 ? all?.stage1 : all?.stage2;

  const chartData: ChartData[] = useMemo(() => {
    if (!stageData) return [];
    return Object.entries(stageData.data_analysis.class_counts).map(([name, count]) => ({ name, count }));
  }, [stageData]);

  const dynamicHeight = Math.max(480, chartData.length * 28 + 160);

  if (isLoading) return <div className="h-screen flex items-center justify-center">불러오는 중...</div>;
  if (error || !stageData) {
    return <div className="p-6 m-6 bg-red-100 text-red-700 rounded-lg font-bold text-center">{error ?? "데이터가 비어 있습니다."}</div>;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFBEA]">
      <div className="sticky top-0 z-10 bg-[#FFFBEA] border-b px-4 sm:px-6 py-3 flex items-center gap-3"
           style={{ borderColor: THEME_COLORS.cardBorder }}>
        <button
          onClick={() => window.close()}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border hover:bg-white"
          style={{ borderColor: THEME_COLORS.cardBorder, color: THEME_COLORS.textPrimary }}
          title="창 닫기"
        >
          <ArrowLeft className="w-4 h-4" />
          닫기
        </button>
        <div className="text-lg sm:text-xl font-bold" style={{ color: THEME_COLORS.textPrimary }}>
          📊 학습 데이터 분포 — {stage === 1 ? "Stage 1: 이진" : "Stage 2: 종 분류"}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="bg-white border rounded-xl p-3 sm:p-4" style={{ borderColor: THEME_COLORS.cardBorder }}>
          <div style={{ width: "100%", height: dynamicHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ top: 16, right: 24, left: 32, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" />
                <YAxis
                  dataKey="name"
                  type="category"
                  interval={0}
                  width={Math.min(240, Math.max(160, window.innerWidth * 0.18))}
                  tick={{ fontSize: 13 }}
                />
                <Tooltip
                  wrapperStyle={{ zIndex: 50 }}
                  contentStyle={{ background: "#fff", border: "1px solid #ddd", borderRadius: 8 }}
                  labelStyle={{ fontWeight: 700 }}
                />
                <Legend />
                <Bar dataKey="count" name="Image Count" fill={THEME_COLORS.primary} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-gray-600 mt-3">
            * 클래스가 많을수록 차트 높이가 자동으로 늘어나며, 페이지 자체는 세로 스크롤이 가능합니다.
          </p>
        </div>
      </div>
    </div>
  );
}
