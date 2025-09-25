import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  Cell
} from 'recharts';
import {
  Database, ShieldCheck, AlertCircle, AreaChart, Info, ChevronDown,
  Search, X, BarChart2
} from 'lucide-react';

/* =========================
 * 1) 설정
 * ========================= */
const API_BASE = (import.meta as any)?.env?.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000';
const DATA_URL_ALL = `${API_BASE}/statistics_all`;

const THEME_COLORS = {
  primary: '#6B4226',
  background: '#FFFBEA',
  cardBorder: '#6B4226',
  textPrimary: '#6B4226',
  success: '#16a34a',
  danger: '#dc2626',
};

/* =========================
 * 2) 타입
 * ========================= */
interface DataAnalysis { source_directory: string; class_counts: Record<string, number>; }
interface ClassificationReportMetrics { precision: number; recall: number; 'f1-score': number; support: number; }
type ClassificationReport = Record<string, ClassificationReportMetrics>;
interface ModelEvaluation {
  accuracy: number; auc?: number | null; classification_report: ClassificationReport;
  confusion_matrix: number[][]; roc_png_url?: string | null; top1_acc?: number; top5_acc?: number;
}
interface AnalysisData { status: string; last_updated: number | null; data_analysis: DataAnalysis; model_evaluation: ModelEvaluation; }
interface StatisticsAll { stage1: AnalysisData; stage2: AnalysisData; }

/* =========================
 * 3) 재사용 UI
 * ========================= */
const Card = ({ children, onClick, className }: { children: React.ReactNode; onClick?: () => void; className?: string; }) => (
  <div onClick={onClick} className={`border-2 shadow-lg rounded-lg ${className ?? ''}`} style={{ backgroundColor: THEME_COLORS.background, borderColor: THEME_COLORS.cardBorder }}>
    {children}
  </div>
);
const CardHeader = ({ children }: { children: React.ReactNode }) => (<div className="p-6 pb-2">{children}</div>);
const CardTitle = ({ children }: { children: React.ReactNode }) => (<div className="text-xl font-bold" style={{ color: THEME_COLORS.textPrimary }}>{children}</div>);
const CardContent = ({ children }: { children: React.ReactNode }) => (<div className="p-6 pt-4">{children}</div>);
const CollapsibleCard = ({ title, children, initiallyOpen = true, onClick, className, }: { title: string; children: React.ReactNode; initiallyOpen?: boolean; onClick?: () => void; className?: string; }) => {
  const [isOpen, setIsOpen] = useState(initiallyOpen);
  return (
    <div className={`border-2 shadow-lg rounded-lg ${className ?? ''}`} style={{ backgroundColor: THEME_COLORS.background, borderColor: THEME_COLORS.cardBorder }}>
      <div className="p-6 pb-2 flex justify-between items-center cursor-pointer" onClick={() => setIsOpen(!isOpen)}>
        <div className="text-xl font-bold" style={{ color: THEME_COLORS.textPrimary }}>{title}</div>
        <button className="p-1 rounded-full hover:bg-amber-200 transition-colors" aria-label="토글">
          <ChevronDown className={`w-6 h-6 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} style={{ color: THEME_COLORS.textPrimary }} />
        </button>
      </div>
      {isOpen && <div className="p-6 pt-4" onClick={onClick}>{children}</div>}
    </div>
  );
};
const StatCard = ({ icon: Icon, title, value, color, }: { icon: React.ElementType; title: string; value: string | number; color?: string; }) => (
  <Card>
    <CardContent>
      <div className="flex items-center justify-center p-4 h-full text-center">
        <Icon className="w-12 h-12 mr-4" style={{ color: color || THEME_COLORS.primary }} />
        <div>
          <p className="text-md font-semibold text-gray-700">{title}</p>
          <p className="text-4xl font-extrabold" style={{ color: color || THEME_COLORS.primary }}>{value}</p>
        </div>
      </div>
    </CardContent>
  </Card>
);

/* =========================
 * 4) 인터랙티브 혼동 행렬
 * ========================= */
const InteractiveConfusionMatrix = ({ matrix, classNames }: { matrix: number[][]; classNames: string[]; }) => {
  const [selectedClass, setSelectedClass] = useState<string | null>(null);

  const chartData = useMemo(() => {
    if (!selectedClass) return [];
    const classIndex = classNames.indexOf(selectedClass);
    if (classIndex === -1) return [];

    const data = [];
    const row = matrix[classIndex];
    for (let j = 0; j < row.length; j++) {
      if (row[j] > 0 || classIndex === j) {
        data.push({
          actual: selectedClass,
          predicted: classNames[j],
          value: row[j],
        });
      }
    }
    data.sort((a, b) => {
      if (a.actual === a.predicted) return -1;
      if (b.actual === b.predicted) return 1;
      return b.value - a.value;
    });
    return data;
  }, [matrix, classNames, selectedClass]);

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="p-3 bg-white border rounded-lg shadow-lg">
          <p className="font-bold">실제: {data.actual}</p>
          <p className="font-bold">예측: {data.predicted}</p>
          <p className="font-bold text-blue-600">횟수: {data.value}</p>
        </div>
      );
    }
    return null;
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row items-center gap-4 mb-4 p-3 bg-amber-50 rounded-md border">
        <div className="flex items-center gap-2">
          <Search className="w-5 h-5 text-amber-700 flex-shrink-0" />
          <label htmlFor="class-selector" className="text-sm font-bold text-gray-700 whitespace-nowrap">분석할 클래스 선택:</label>
        </div>
        <select
          id="class-selector"
          value={selectedClass || ''}
          onChange={(e) => setSelectedClass(e.target.value || null)}
          className="p-2 border-2 rounded-lg w-full sm:w-auto"
          style={{ borderColor: THEME_COLORS.cardBorder }}
        >
          <option value="">-- 버섯 종류를 선택하세요 --</option>
          {classNames.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        {selectedClass && (
          <button onClick={() => setSelectedClass(null)} className="flex items-center gap-2 px-3 py-2 text-sm bg-white rounded-lg border hover:bg-amber-100 whitespace-nowrap">
            <X className="w-4 h-4" /> 선택 해제
          </button>
        )}
      </div>
      <div style={{ width: '100%', height: 400 }}>
        {!selectedClass ? (
          <div className="flex items-center justify-center h-full text-gray-500 bg-gray-50 rounded-lg">
            <p>👆 위 목록에서 분석할 버섯 종류를 선택하세요.</p>
          </div>
        ) : (
          <ResponsiveContainer>
            <BarChart layout="vertical" data={chartData} margin={{ top: 5, right: 30, left: 100, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" allowDecimals={false} />
              <YAxis dataKey="predicted" type="category" width={150} tick={{ fontSize: 12 }} />
              <Tooltip cursor={{ fill: 'rgba(239, 246, 255, 0.5)' }} content={<CustomTooltip />} />
              <Legend />
              <Bar dataKey="value" name="예측 횟수">
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.actual === entry.predicted ? THEME_COLORS.success : THEME_COLORS.danger} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </>
  );
};

/* =========================
 * 5) 분류 리포트 테이블
 * ========================= */
const ReportTableContent = ({ report, order }: { report: ClassificationReport; order: string[]; }) => (
  <>
    <div className="overflow-auto">
      <table className="min-w-full text-sm border">
        <thead><tr className="bg-amber-100">
          <th className="px-3 py-2 text-left">Class</th>
          <th className="px-3 py-2 text-right">Precision</th>
          <th className="px-3 py-2 text-right">Recall</th>
          <th className="px-3 py-2 text-right">F1</th>
          <th className="px-3 py-2 text-right">Support</th>
        </tr></thead>
        <tbody>
          {order.map(cls => {
            const m = report[cls]; if (!m) return null;
            return (
              <tr key={cls} className="border-t">
                <td className="px-3 py-2">{cls}</td>
                <td className="px-3 py-2 text-right">{(m.precision ?? 0).toFixed(3)}</td>
                <td className="px-3 py-2 text-right">{(m.recall ?? 0).toFixed(3)}</td>
                <td className="px-3 py-2 text-right">{(m['f1-score'] ?? 0).toFixed(3)}</td>
                <td className="px-3 py-2 text-right">{m.support ?? 0}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-gray-500 mt-2">* 클래스 순서는 데이터 분포(class_counts)의 키 순서를 따릅니다.</p>
  </>
);

/* =========================
 * 6) Stage별 섹션 렌더링
 * ========================= */
function StageSection({ data, currentStage }: { data: AnalysisData; currentStage: 1 | 2; }) {
  const classCounts = data?.data_analysis?.class_counts ?? {};
  const distChartData = useMemo(() => Object.entries(classCounts).map(([name, count]) => ({ name, count })), [classCounts]);
  const classNames = useMemo(() => Object.keys(classCounts), [classCounts]);
  const report = data?.model_evaluation?.classification_report ?? {};
  const reportOrder = useMemo(() => {
    const keys = Object.keys(report);
    const excluded = new Set(['accuracy', 'macro avg', 'weighted avg', 'micro avg', 'samples avg']);
    return classNames.filter(k => keys.includes(k) && !excluded.has(k));
  }, [report, classNames]);
  const isStage2 = data?.model_evaluation?.top1_acc !== undefined;
  const mainAccuracy = isStage2 ? (data.model_evaluation.top1_acc ?? 0) : (data.model_evaluation.accuracy ?? 0);
  const accuracyPct = (mainAccuracy * 100).toFixed(2);
  const accuracyTitle = isStage2 ? 'Top-1 정확도' : '모델 정확도';
  const aucStr = data?.model_evaluation?.auc != null ? (data.model_evaluation.auc as number).toFixed(4) : '—';
  const top5AccPct = ((data?.model_evaluation?.top5_acc ?? 0) * 100).toFixed(2);
  const totalImages = Object.values(classCounts).reduce((a, b) => a + b, 0).toLocaleString();
  const matrix = data?.model_evaluation?.confusion_matrix ?? [[0, 0], [0, 0]];

  const DataDistributionChartPreview = () => (
    <div className="bg-white border rounded-lg" style={{ borderColor: THEME_COLORS.cardBorder }}>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={distChartData} layout="vertical" margin={{ top: 5, right: 30, left: 30, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis type="number" />
          <YAxis dataKey="name" type="category" width={150} tick={{ fontSize: 12 }} />
          <Tooltip wrapperStyle={{ zIndex: 20 }} contentStyle={{ background: '#fff', border: '1px solid #ddd', borderRadius: 8 }} labelStyle={{ fontWeight: 700 }} />
          <Legend />
          <Bar dataKey="count" name="Image Count" fill={THEME_COLORS.primary} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );

  const openDistributionPage = (e?: React.MouseEvent) => {
    e?.stopPropagation?.();
    window.open(`/distribution?stage=${currentStage}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard title={accuracyTitle} value={`${accuracyPct}%`} icon={ShieldCheck} color={THEME_COLORS.success} />
        {isStage2
          ? <StatCard title="Top-5 Accuracy" value={`${top5AccPct}%`} icon={ShieldCheck} color={THEME_COLORS.primary} />
          : <StatCard title="AUC 점수" value={aucStr} icon={AreaChart} color={THEME_COLORS.primary} />
        }
        <StatCard title="총 학습 이미지" value={totalImages} icon={Database} />
      </div>

      <div className="grid grid-cols-1 gap-6">
        <Card onClick={openDistributionPage} className="cursor-pointer hover:ring-2 hover:ring-amber-400">
          <CardHeader><CardTitle>📊 학습 데이터 분포</CardTitle></CardHeader>
          <CardContent>
            <DataDistributionChartPreview />
            <div className="flex items-center gap-3 mt-3">
              <button onClick={openDistributionPage} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border hover:bg-amber-100" style={{ borderColor: THEME_COLORS.cardBorder, color: THEME_COLORS.textPrimary }}>
                새 탭에서 크게 보기
              </button>
              <p className="text-xs text-gray-600">* 차트를 클릭해도 새 탭으로 열립니다.</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {isStage2 ? (
        <>
          <CollapsibleCard title="📄 분류 리포트 (Precision / Recall / F1 / Support)" initiallyOpen={false}>
            <ReportTableContent report={report} order={reportOrder} />
          </CollapsibleCard>
          
          {/* ✨ FIX: CollapsibleCard를 일반 Card로 변경하여 항상 보이도록 수정 */}
          <Card>
            <CardHeader><CardTitle>📈 혼동 행렬 (Confusion Matrix)</CardTitle></CardHeader>
            <CardContent>
              <InteractiveConfusionMatrix matrix={matrix} classNames={classNames} />
            </CardContent>
          </Card>
        </>
      ) : (
        <>
          <Card><CardHeader><CardTitle>📄 분류 리포트 (Precision / Recall / F1 / Support)</CardTitle></CardHeader><CardContent><ReportTableContent report={report} order={reportOrder} /></CardContent></Card>
          <Card><CardHeader><CardTitle>📈 혼동 행렬 (Confusion Matrix)</CardTitle></CardHeader><CardContent><InteractiveConfusionMatrix matrix={matrix} classNames={classNames} /></CardContent></Card>
        </>
      )}

      <div className="flex items-center gap-2 text-sm text-gray-700">
        <AlertCircle className="w-4 h-4" /><span>백엔드 CORS에 <code>http://localhost:5173</code> 포함, <code>/statistics_all</code> 스키마 및 응답 확인</span>
      </div>
    </>
  );
}

/* =========================
 * 7) 메인 컴포넌트
 * ========================= */
export function DatasetTab() {
  const [all, setAll] = useState<StatisticsAll | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<1 | 2>(2);

  const stageData = stage === 1 ? all?.stage1 : all?.stage2;

  useEffect(() => {
    axios.get<StatisticsAll>(DATA_URL_ALL)
      .then((res) => setAll(res.data))
      .catch((e) => { console.error(e); setError('분석 데이터 로딩 실패! /statistics_all 및 CORS(5173) 설정 확인'); })
      .finally(() => setIsLoading(false));
  }, []);

  if (isLoading) return <div className="flex items-center justify-center h-64 font-bold">✨ 분석 데이터를 불러오는 중...</div>;
  if (error || !all || !stageData) {
    return <div className="p-8 m-8 bg-red-100 text-red-700 font-bold text-center rounded-lg">{error ?? '데이터가 비어 있습니다.'}</div>;
  }

  return (
    <div className="space-y-8 p-4 sm:p-6 bg-amber-50 min-h-screen">
      <div className="flex gap-2">
        <button
          onClick={() => setStage(1)} aria-selected={stage === 1}
          className={`relative px-4 py-2 rounded-lg border font-medium transition-all duration-200 will-change-transform ${stage === 1 ? 'text-white shadow-lg ring-2 ring-green-300' : 'bg-white hover:bg-amber-100 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0'}`}
          style={{ borderColor: THEME_COLORS.cardBorder, backgroundColor: stage === 1 ? '#8BC34A' : undefined, color: stage === 1 ? '#ffffff' : THEME_COLORS.textPrimary }}>
          {stage === 1 && <span className="absolute left-3 right-3 -bottom-1 h-0.5 bg-green-600 rounded-full" />}
          Stage 1: 이진(버섯/비버섯)
        </button>
        <button
          onClick={() => setStage(2)} aria-selected={stage === 2}
          className={`relative px-4 py-2 rounded-lg border font-medium transition-all duration-200 will-change-transform ${stage === 2 ? 'text-white shadow-lg ring-2 ring-green-300' : 'bg-white hover:bg-amber-100 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0'}`}
          style={{ borderColor: THEME_COLORS.cardBorder, backgroundColor: stage === 2 ? '#8BC34A' : undefined, color: stage === 2 ? '#ffffff' : THEME_COLORS.textPrimary }}>
          {stage === 2 && <span className="absolute left-3 right-3 -bottom-1 h-0.5 bg-green-600 rounded-full" />}
          Stage 2: 종 분류
        </button>
      </div>

      <StageSection data={stageData} currentStage={stage} />
    </div>
  );
}