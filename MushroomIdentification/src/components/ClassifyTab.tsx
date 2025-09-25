// src/components/ClassifyTab.tsx

import { useState } from 'react';
import axios from 'axios';
import { Upload, Camera, AlertTriangle, CheckCircle, HelpCircle, Bot, BrainCircuit, Leaf, XCircle, ExternalLink } from 'lucide-react';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';

// 서버 API 주소
const API_BASE_URL = 'http://127.0.0.1:8000'; 

// --- 새로운 2단계 API 응답 타입 정의 ---
interface Stage1Result {
    is_mushroom: boolean;
    probability: number;
}

interface TopKItem {
    rank: number;
    scientific_name: string;
    korean_name?: string;
    common_name?: string;
    edible_note?: string;
    use_type?: string;
    probability_percent: number;
    wikipedia_url?: string;
    description?: string;
}

interface Stage2Result {
    toxicity_prob: number;
    toxicity_label: string;
    topk: TopKItem[];
}

interface Predict2StageResponse {
    stage1: Stage1Result;
    stage2?: Stage2Result;
}

// 스켈레톤 로딩 컴포넌트
function ResultSkeleton() {
    return (
        <div className="p-4 rounded-lg border-l-4 bg-gray-200/50 animate-pulse" style={{ borderLeftColor: '#ccc' }}>
            <div className="flex items-center justify-between mb-2">
                <div>
                    <div className="h-6 w-40 bg-gray-300 rounded-md"></div>
                    <div className="h-4 w-48 bg-gray-300 rounded-md mt-2"></div>
                </div>
                <div className="h-8 w-24 bg-gray-300 rounded-full"></div>
            </div>
            <div className="h-5 w-32 bg-gray-300 rounded-md"></div>
            <div className="space-y-2 mt-3">
                <div className="h-4 w-full bg-gray-300 rounded-md"></div>
                <div className="h-4 w-5/6 bg-gray-300 rounded-md"></div>
            </div>
        </div>
    );
}


export function ClassifyTab() {
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [uploadedImage, setUploadedImage] = useState<string | null>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    // API 전체 응답을 저장할 새로운 state
    const [analysisResult, setAnalysisResult] = useState<Predict2StageResponse | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setSelectedFile(file);
            const reader = new FileReader();
            reader.onload = (e) => {
                setUploadedImage(e.target?.result as string);
                setAnalysisResult(null); // 새 이미지 업로드 시 이전 결과 초기화
                setError(null);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleClassify = async () => {
        if (!selectedFile) return;
        
        setIsAnalyzing(true);
        setAnalysisResult(null);
        setError(null);
        
        const formData = new FormData();
        formData.append('file', selectedFile);

        try {
            const response = await axios.post<Predict2StageResponse>(
                `${API_BASE_URL}/predict`, 
                formData
            );
            setAnalysisResult(response.data);
        } catch (err) {
            console.error("분류 API 오류:", err);
            setError("분석 중 오류가 발생했습니다. 서버 상태를 확인하거나 다른 사진으로 시도해 주세요.");
        } finally {
            setIsAnalyzing(false);
        }
    };

    // 독성 라벨에 따라 스타일과 텍스트 반환
    const getToxicityInfo = (label: string | undefined | null) => {
        if (!label) return { style: { backgroundColor: '#6B4226', color: '#F3E5AB' }, text: '🟡 정보 없음' };
        
        const lowerLabel = label.toLowerCase();
        if (lowerLabel.includes("독") || lowerLabel.includes("1") || lowerLabel.includes("poison")) {
            return { style: { backgroundColor: '#dc2626', color: 'white' }, text: '🔴 독성 위험' };
        }
        if (lowerLabel.includes("식용") || lowerLabel.includes("무독") || lowerLabel.includes("0") || lowerLabel.includes("edible")) {
            return { style: { backgroundColor: '#16a34a', color: 'white' }, text: '🟢 식용/무독' };
        }
        // 기타 (주의 등)
        return { style: { backgroundColor: '#f59e0b', color: 'white' }, text: `🟡 ${label}` };
    };

    return (
        <div className="space-y-6">
            {/* --- 이미지 업로드 섹션 --- */}
            <Card className="border-2" style={{ backgroundColor: '#F3E5AB', borderColor: '#6B4226' }}>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2" style={{ color: '#6B4226' }}>
                        <Camera className="w-5 h-5" /> 버섯 사진 업로드
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="space-y-4">
                        <div className="border-2 border-dashed rounded-lg p-8 text-center" style={{ borderColor: '#8FBF6A', backgroundColor: 'rgba(143, 191, 106, 0.1)'}}>
                            {!uploadedImage ? (
                                <>
                                    <Upload className="w-12 h-12 mx-auto mb-4" style={{ color: '#6B4226' }} />
                                    <p style={{ color: '#6B4226' }} className="mb-4">버섯 사진을 업로드하여 독성 여부를 확인하세요</p>
                                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" id="image-upload" />
                                    <Button asChild className="text-white" style={{ backgroundColor: '#8FBF6A' }}>
                                        <label htmlFor="image-upload" className="cursor-pointer">사진 선택</label>
                                    </Button>
                                </>
                            ) : (
                                <div className="relative">
                                    <img src={uploadedImage} alt="업로드된 버섯" className="w-full h-full max-h-64 object-contain rounded-lg" />
                                    <div className="absolute top-2 right-2">
                                        <Button variant="outline" size="sm" onClick={() => { setUploadedImage(null); setSelectedFile(null); setAnalysisResult(null); }}
                                            className="bg-white/90 hover:bg-white border-2" style={{ borderColor: '#8FBF6A', color: '#6B4226' }}>
                                            새 사진
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                        {uploadedImage && (
                            <div className="text-center">
                                <Button onClick={handleClassify} disabled={isAnalyzing} className="text-white px-8 py-2 text-lg font-bold" style={{ backgroundColor: '#8FBF6A' }}>
                                    {isAnalyzing ? '분석 중...' : '결과 확인하기'}
                                </Button>
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* API 호출 에러 메시지 */}
            {error && <p className="text-center text-red-600 font-semibold">{error}</p>}
            
            {/* 분석 중 스켈레톤 UI */}
            {isAnalyzing && (
                 <Card className="border-2" style={{ backgroundColor: '#F3E5AB', borderColor: '#6B4226' }}>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2" style={{ color: '#6B4226' }}>
                            <Bot className="w-5 h-5 animate-spin" /> AI가 분석 중입니다...
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4"><ResultSkeleton /></CardContent>
                </Card>
            )}

            {/* --- 분석 결과 표시 --- */}
            {analysisResult && !isAnalyzing && (
                <>
                    {/* Stage 1: 버섯이 아닌 경우 */}
                    {!analysisResult.stage1.is_mushroom ? (
                        <Card className="border-2" style={{ backgroundColor: '#fffbeb', borderColor: '#f59e0b' }}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-amber-600">
                                    <XCircle className="w-5 h-5" /> 1차 분석 결과
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="text-center">
                                <p className="text-lg font-semibold" style={{ color: '#6B4226' }}>AI가 이미지를 버섯이 아닐 가능성이 높다고 판단했습니다.</p>
                                <p className="text-sm opacity-80" style={{ color: '#6B4226' }}>(버섯일 확률: {(analysisResult.stage1.probability * 100).toFixed(1)}%)</p>
                            </CardContent>
                        </Card>
                    ) : (
                        // Stage 2: 버섯인 경우
                        analysisResult.stage2 && (
                            <div className="space-y-6">
                                <Card className="border-2 shadow-lg" style={{ backgroundColor: '#F3E5AB', borderColor: '#6B4226' }}>
                                    <CardHeader>
                                        <CardTitle className="flex items-center gap-2" style={{ color: '#6B4226' }}><BrainCircuit className="w-5 h-5" /> AI 종합 분석 결과</CardTitle>
                                    </CardHeader>
                                    <CardContent className="text-center space-y-2">
                                        <p className="text-lg" style={{ color: '#6B4226' }}>
                                            가장 유력한 후보는 <strong className="font-bold text-xl">{analysisResult.stage2.topk[0]?.common_name || analysisResult.stage2.topk[0]?.scientific_name}</strong> 입니다.
                                        </p>
                                     
                                    </CardContent>
                                </Card>

                                {analysisResult.stage2.topk.map((item, index) => (
                                    <Card key={item.rank} className={`border-2 ${index === 0 ? 'border-green-600' : 'border-transparent'}`} style={{ backgroundColor: 'rgba(243, 229, 171, 0.5)'}}>
                                        <CardHeader>
                                            <div className="flex justify-between items-start">
                                                <div>
                                                    <CardTitle className="flex items-center gap-3" style={{ color: '#6B4226' }}>
                                                        <Leaf className="w-6 h-6"/>
                                                        <span>{item.rank}. {item.common_name || item.scientific_name}</span>
                                                    </CardTitle>
                                                    <p className="text-sm italic opacity-80 ml-9" style={{ color: '#6B4226' }}>{item.korean_name} ({item.scientific_name})</p>
                                                </div>
                                                 <Badge style={getToxicityInfo(item.edible_note).style}>{getToxicityInfo(item.edible_note).text}</Badge>
                                            </div>
                                        </CardHeader>
                                        <CardContent className="space-y-2">
                                            <p className="font-semibold" style={{ color: '#6B4226' }}>신뢰도: {item.probability_percent.toFixed(2)}%</p>
                                            <p className="text-sm" style={{ color: '#6B4226' }}>{item.description}</p>
                                            {item.wikipedia_url && (
                                                <a href={item.wikipedia_url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 hover:underline flex items-center gap-1">
                                                    위키피디아에서 더보기 <ExternalLink className="w-4 h-4" />
                                                </a>
                                            )}
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        )
                    )}
                </>
            )}

            {/* --- 안전 수칙 --- */}
            <Card className="border-2" style={{ backgroundColor: '#F3E5AB', borderColor: '#dc2626' }}>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-red-600">
                        <AlertTriangle className="w-5 h-5" /> 중요한 안전 수칙
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <ul className="space-y-2 text-sm list-disc list-inside" style={{ color: '#6B4226' }}>
                        <li>분석 결과는 참고용이며, 100% 정확하지 않을 수 있습니다.</li>
                        <li>확실하지 않은 버섯은 절대 섭취하지 마세요.</li>
                        <li>야생 버섯 채취 시 전문가와 동행하는 것을 권장합니다.</li>
                        <li>중독 증상이 나타나면 즉시 병원에 방문하세요.</li>
                    </ul>
                </CardContent>
            </Card>
        </div>
    );
}