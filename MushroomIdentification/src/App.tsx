// src/App.tsx

import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

import { Header } from './components/Header';
import type { TabId } from './components/Header';
import { ClassifyTab } from './components/ClassifyTab';
import { InfoTab } from './components/InfoTab';
import { DatasetTab } from './components/DatasetTab';
import DataDistributionPage from './components/DataDistributionPage';

/** 기존 탭형 화면을 보존하는 홈 레이아웃 */
function HomeLayout() {
  const [activeTab, setActiveTab] = useState<TabId>('info');

  const renderContent = () => {
    switch (activeTab) {
      case 'info':
        return <InfoTab />;
      case 'classify':
        return <ClassifyTab />;
      case 'dataset':
        return <DatasetTab />;
      default:
        return <InfoTab />;
    }
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#F3E5AB' }}>
      <Header activeTab={activeTab} onTabChange={setActiveTab} />

      <main className="max-w-6xl mx-auto px-6 py-8">
        {renderContent()}
      </main>

      {/* Footer */}
      <footer
        className="mt-16 py-8 border-t"
        style={{ backgroundColor: '#6B4226', borderTopColor: '#8FBF6A' }}
      >
        <div className="max-w-6xl mx-auto px-6 text-center">
          <p className="text-white/80 text-sm">
             버섯도감 © 2025 | 안전한 버섯 판별을 위한 AI 서비스
          </p>
          <p className="text-white/60 text-xs mt-2">
            본 서비스는 참고용이며, 정확한 판별을 위해서는 전문가 상담을 권장합니다.
          </p>
        </div>
      </footer>
    </div>
  );
}

/** 라우팅 엔트리 */
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* 홈(탭형 레이아웃) */}
        <Route path="/" element={<HomeLayout />} />

        {/* 학습 데이터 분포 대형 페이지 (새 탭에서 열도록 사용) */}
        <Route path="/distribution" element={<DataDistributionPage />} />

        {/* 그 외는 홈으로 */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}