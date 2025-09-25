import { Badge } from "./ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { ImageWithFallback } from "./figma/ImageWithFallback";

interface MushroomCardProps {
  name: string;
  scientificName: string;
  type: 'edible' | 'toxic' | 'unknown';
  description: string;
  imageUrl: string;
  characteristics: string[];
}

export function MushroomCard({ 
  name, 
  scientificName, 
  type, 
  description, 
  imageUrl, 
  characteristics 
}: MushroomCardProps) {
  const getTypeStyle = (type: string) => {
    switch (type) {
      case 'edible':
        return { backgroundColor: '#8FBF6A', color: 'white' };
      case 'toxic':
        return { backgroundColor: '#dc2626', color: 'white' };
      default:
        return { backgroundColor: '#6B4226', color: '#F3E5AB' };
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'edible':
        return '🟢 식용';
      case 'toxic':
        return '🔴 독성';
      default:
        return '🟡 미분류';
    }
  };

  return (
    <Card 
      className="overflow-hidden border-2 hover:shadow-lg transition-all duration-300 hover:scale-105"
      style={{ 
        backgroundColor: '#F3E5AB',
        borderColor: '#6B4226'
      }}
    >
      <CardHeader className="p-0">
        <div className="relative">
          <ImageWithFallback
            src={imageUrl}
            alt={name}
            className="w-full h-48 object-cover"
          />
          <div className="absolute top-3 right-3">
            <Badge 
              className="px-3 py-1 text-sm font-medium"
              style={getTypeStyle(type)}
            >
              {getTypeLabel(type)}
            </Badge>
          </div>
        </div>
      </CardHeader>
      
      <CardContent className="p-4">
        <CardTitle 
          className="text-lg mb-1"
          style={{ color: '#6B4226' }}
        >
          {name}
        </CardTitle>
        <p 
          className="text-sm italic mb-3 opacity-80"
          style={{ color: '#6B4226' }}
        >
          {scientificName}
        </p>
        
        <p 
          className="text-sm mb-4 leading-relaxed"
          style={{ color: '#6B4226' }}
        >
          {description}
        </p>

        <div className="space-y-2">
          <h4 
            className="text-sm font-medium"
            style={{ color: '#6B4226' }}
          >
            주요 특징:
          </h4>
          <div className="flex flex-wrap gap-1">
            {characteristics.map((char, index) => (
              <Badge
                key={index}
                variant="outline"
                className="text-xs px-2 py-1"
                style={{ 
                  borderColor: '#8FBF6A',
                  color: '#6B4226',
                  backgroundColor: 'rgba(143, 191, 106, 0.1)'
                }}
              >
                {char}
              </Badge>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}