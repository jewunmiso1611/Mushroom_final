// src/components/InfoTab.tsx (최종 수정 - 더 큰 버튼)

import { useState, useEffect } from 'react';
import axios from 'axios';
import { Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { MushroomCard } from './MushroomCard';

const API_BASE_URL = 'http://127.0.0.1:8000';

interface MushroomInfo {
  scientific_name: string;
  common_name: string;
  edible: string;
  description: string;
  wikipedia_url?: string;
  image_url?: string;
}

const transformMushroomData = (data: MushroomInfo) => ({
    id: data.scientific_name,
    name: data.common_name,
    scientificName: data.scientific_name,
    type: (data.edible === '1' ? 'toxic' : 'edible') as 'toxic' | 'edible',
    description: data.description,
    imageUrl: data.image_url ? `${API_BASE_URL}${data.image_url}` : '', 
    characteristics: [],
});

export function InfoTab() {
  const [allMushrooms, setAllMushrooms] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [currentPage, setCurrentPage] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const itemsPerPage = 6;

  useEffect(() => {
      const fetchMushrooms = async () => {
          setIsLoading(true);
          setError(null);
          try {
              const response = await axios.get<MushroomInfo[]>(`${API_BASE_URL}/info`, {
                  params: { query: searchTerm || undefined }
              });
              setAllMushrooms(response.data.map(transformMushroomData));
          } catch (err) {
              console.error("버섯 정보 API 오류:", err);
              setError("데이터를 불러오는 데 실패했습니다.");
          } finally {
              setIsLoading(false);
          }
      };

      const handler = setTimeout(() => {
          fetchMushrooms();
      }, 300);

      return () => clearTimeout(handler);
  }, [searchTerm]);

  const filteredMushrooms = allMushrooms.filter(mushroom => 
    filterType === 'all' || mushroom.type === filterType
  );

  useEffect(() => {
    const newTotalPages = Math.ceil(filteredMushrooms.length / itemsPerPage);
    if (currentPage >= newTotalPages && newTotalPages > 0) {
      setCurrentPage(newTotalPages - 1);
    } else if (newTotalPages === 0) {
      setCurrentPage(0);
    }
  }, [filteredMushrooms, itemsPerPage, currentPage]);

  const totalPages = Math.ceil(filteredMushrooms.length / itemsPerPage);
  const paginatedMushrooms = filteredMushrooms.slice(
    currentPage * itemsPerPage,
    (currentPage + 1) * itemsPerPage
  );

  const handleNextPage = () => {
    if (currentPage < totalPages - 1) setCurrentPage(currentPage + 1);
  };

  const handlePrevPage = () => {
    if (currentPage > 0) setCurrentPage(currentPage - 1);
  };

  const handleSearch = (term: string) => {
    setSearchTerm(term);
    setCurrentPage(0);
  };

  const handleFilterChange = (filter: string) => {
    setFilterType(filter);
    setCurrentPage(0);
  };

  return (
    <div className="space-y-6">
      {/* Search and Filter */}
      <div 
        className="p-6 rounded-lg border-2"
        style={{ backgroundColor: '#F3E5AB', borderColor: '#6B4226' }}
      >
        <h2 className="text-xl font-bold mb-4" style={{ color: '#6B4226' }}>
          🔍 버섯 도감 검색
        </h2>
        <div className="flex gap-4 flex-wrap">
          <div className="flex-1 min-w-64">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#6B4226' }} />
              <Input
                placeholder="버섯 이름 또는 학명으로 검색..."
                value={searchTerm}
                onChange={(e) => handleSearch(e.target.value)}
                className="pl-10 border-2"
                style={{ borderColor: '#8FBF6A', backgroundColor: 'white' }}
              />
            </div>
          </div>
          <Select value={filterType} onValueChange={handleFilterChange}>
            <SelectTrigger className="w-48 border-2" style={{ borderColor: '#8FBF6A', backgroundColor: 'white' }}>
              <Filter className="w-4 h-4 mr-2" style={{ color: '#6B4226' }} />
              <SelectValue placeholder="분류별 필터" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">전체</SelectItem>
              <SelectItem value="edible">🟢 식용버섯</SelectItem>
              <SelectItem value="toxic">🔴 독버섯</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Results */}
      <div>
        {isLoading ? (
            <div className="text-center p-10">데이터를 불러오는 중...</div>
        ) : error ? (
            <div className="text-center p-10 text-red-600">{error}</div>
        ) : (
            <>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-medium" style={{ color: '#6B4226' }}>
                    검색 결과 ({filteredMushrooms.length}개)
                    {totalPages > 1 && (
                      <span className="text-sm opacity-80 ml-2">
                        ({currentPage + 1}/{totalPages} 페이지)
                      </span>
                    )}
                  </h3>
                </div>
                
                <div className="flex items-center justify-center gap-4">
                  
                  {/* 왼쪽 버튼 */}
                  <div className="w-28 flex-shrink-0 flex justify-center"> {/* [크기 수정] 버튼 공간 확보 */}
                    {totalPages > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={handlePrevPage}
                        disabled={currentPage === 0}
                        className="w-28 h-28 rounded-full shadow-lg border-2
                                   bg-[#AF9368] border-t-[#c3b091] border-l-[#c3b091] border-b-[#9b7e56] border-r-[#9b7e56] 
                                   text-[#6B4226]
                                   hover:bg-[#9b7e56] 
                                   active:shadow-inner active:border-b-[#c3b091] active:border-r-[#c3b091] active:border-t-[#9b7e56] active:border-l-[#9b7e56]
                                   disabled:opacity-20 disabled:cursor-not-allowed
                                   transition-all duration-150"
                      >
                        <ChevronLeft className="w-20 h-20" /> {/* [크기 수정] 아이콘 크기 */}
                      </Button>
                    )}
                  </div>

                  {/* 카드 그리드 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 min-h-[400px] flex-grow">
                    {paginatedMushrooms.map(mushroom => (
                      <MushroomCard
                        key={mushroom.id}
                        name={mushroom.name}
                        scientificName={mushroom.scientificName}
                        type={mushroom.type}
                        description={mushroom.description}
                        imageUrl={mushroom.imageUrl}
                        characteristics={mushroom.characteristics}
                      />
                    ))}
                  </div>

                  {/* 오른쪽 버튼 */}
                   <div className="w-28 flex-shrink-0 flex justify-center"> {/* [크기 수정] 버튼 공간 확보 */}
                    {totalPages > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={handleNextPage}
                        disabled={currentPage >= totalPages - 1}
                        className="w-28 h-28 rounded-full shadow-lg border-2
                                   bg-[#AF9368] border-t-[#c3b091] border-l-[#c3b091] border-b-[#9b7e56] border-r-[#9b7e56] 
                                   text-[#6B4226]
                                   hover:bg-[#9b7e56] 
                                   active:shadow-inner active:border-b-[#c3b091] active:border-r-[#c3b091] active:border-t-[#9b7e56] active:border-l-[#9b7e56]
                                   disabled:opacity-20 disabled:cursor-not-allowed
                                   transition-all duration-150"
                      >
                        <ChevronRight className="w-20 h-20" /> {/* [크기 수정] 아이콘 크기 */}
                      </Button>
                    )}
                  </div>
                </div>

                {filteredMushrooms.length === 0 && !isLoading && (
                    <div className="text-center py-12 rounded-lg border-2 border-dashed"
                        style={{ borderColor: '#8FBF6A', backgroundColor: 'rgba(143, 191, 106, 0.05)' }}
                    >
                        <p className="text-lg" style={{ color: '#6B4226' }}>검색 결과가 없습니다</p>
                    </div>
                )}
            </>
        )}
      </div>
    </div>
  );
}