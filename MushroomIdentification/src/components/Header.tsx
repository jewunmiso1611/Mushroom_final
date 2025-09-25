// src/components/Header.tsx
import { BookOpen, Database, Shield } from 'lucide-react';
import Mlogo from '../assets/Mlogo.png';

// 탭 id를 타입으로 명확히 정의하고 export
export type TabId = 'info' | 'classify' | 'dataset';

interface HeaderProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
}

export function Header({ activeTab, onTabChange }: HeaderProps) {
  const tabs: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'info',     label: '버섯정보', icon: BookOpen },
    { id: 'classify', label: '버섯분류', icon: Shield },
    { id: 'dataset',  label: '데이터셋', icon: Database },
  ];

  return (
    <header className="w-full px-6 py-4" style={{ backgroundColor: '#6B4226' }}>
      <div className="max-w-6xl mx-auto">
        {/* Logo and Title */}
        <div className="flex items-center gap-3 mb-6">
          <img src={Mlogo} alt="버섯도감 로고" className="w-16 h-16 object-contain" />
          <div>
            <h1 className="text-2xl font-bold text-white">버섯도감</h1>
            <p className="text-sm opacity-90" style={{ color: '#F3E5AB' }}>
              안전한 버섯 판별과 정보 서비스
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`
                  flex items-center gap-2 px-6 py-3 rounded-lg transition-all duration-200
                  border-2 border-transparent
                  ${isActive ? 'text-white shadow-lg' : 'text-white/80 hover:text-white hover:bg-white/10'}
                `}
                style={{
                  backgroundColor: isActive ? '#8FBF6A' : 'transparent',
                  borderColor: isActive ? '#F3E5AB' : 'transparent',
                }}
              >
                <Icon className="w-5 h-5" />
                <span className="font-medium">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
