import { Navigate, Route, Routes } from 'react-router';
import { useApp } from '../../lib/app';
import Body from './Body';
import Compare from './Compare';
import { LogLayout } from './data';
import Food from './Food';
import { Consistency, Rests } from './Habits';
import Learned from './Learned';
import Overview from './Overview';
import Photos from './Photos';
import { ExerciseTrend, Strength } from './Strength';
import Volume from './Volume';
import Week from './Week';
import './progress.css';

export default function Progress() {
  const { prefs } = useApp();
  return <Routes>
    <Route element={<LogLayout />}><Route index element={<Overview />} /><Route path="strength" element={<Strength />} /><Route path="exercise/:id" element={<ExerciseTrend />} /><Route path="volume" element={<Volume />} /><Route path="consistency" element={<Consistency />} /><Route path="rest" element={<Rests />} /><Route path="compare" element={<Compare />} /><Route path="week" element={<Week />} /><Route path="learned" element={<Learned />} /></Route>
    <Route path="body" element={<Body />} /><Route path="photos" element={<Photos />} />{prefs.modules.nutrition && <Route path="nutrition" element={<Food />} />}
    <Route path="*" element={<Navigate to="/progress" replace />} />
  </Routes>;
}
