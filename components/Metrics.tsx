import React from 'react';
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';

interface MetricsProps {
  activityLevel: number;
}

const data = [
  { subject: 'Logic', A: 120, fullMark: 150 },
  { subject: 'Creativity', A: 98, fullMark: 150 },
  { subject: 'Encryption', A: 86, fullMark: 150 },
  { subject: 'Speed', A: 99, fullMark: 150 },
  { subject: 'Accuracy', A: 85, fullMark: 150 },
  { subject: 'Chaos', A: 65, fullMark: 150 },
];

const activityData = Array.from({ length: 20 }, (_, i) => ({
  name: i.toString(),
  uv: Math.floor(Math.random() * 100),
  pv: Math.floor(Math.random() * 100)
}));

export const CoreRadar: React.FC = () => {
  return (
    <div className="h-48 w-full bg-shadow-900/50 border border-shadow-700 rounded p-2">
      <h3 className="text-xs font-mono text-shadow-400 mb-2">NEURAL_WEIGHTS</h3>
      <ResponsiveContainer width="100%" height="90%">
        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={data}>
          <PolarGrid stroke="#3f3f46" />
          <PolarAngleAxis dataKey="subject" tick={{ fill: '#71717a', fontSize: 10 }} />
          <PolarRadiusAxis angle={30} domain={[0, 150]} tick={false} axisLine={false} />
          <Radar
            name="Shadow"
            dataKey="A"
            stroke="#ef4444"
            fill="#ef4444"
            fillOpacity={0.3}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const NetworkActivity: React.FC<{ active: boolean }> = ({ active }) => {
  const [chartData, setChartData] = React.useState(activityData);

  React.useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => {
      setChartData(prev => {
        const next = [...prev.slice(1), {
          name: Date.now().toString(),
          uv: Math.floor(Math.random() * 90) + 10,
          pv: Math.floor(Math.random() * 90) + 10
        }];
        return next;
      });
    }, 500);
    return () => clearInterval(interval);
  }, [active]);

  return (
    <div className="h-32 w-full bg-shadow-900/50 border border-shadow-700 rounded p-2 mt-4 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-red-500/50 to-transparent animate-pulse"></div>
      <h3 className="text-xs font-mono text-shadow-400 mb-2">DATA_STREAM_IO</h3>
      <ResponsiveContainer width="100%" height="80%">
        <LineChart data={chartData}>
          <Line type="monotone" dataKey="uv" stroke="#ef4444" strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="pv" stroke="#52525b" strokeWidth={1} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};