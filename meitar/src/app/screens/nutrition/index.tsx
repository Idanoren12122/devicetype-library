import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import './nutrition.css';
import Day from './Day';
import Add from './Add';

const Targets = lazy(() => import('./targets')), Scan = lazy(() => import('./Scan')), Recipes = lazy(() => import('./Recipes')), RecipePage = lazy(() => import('./RecipePage')), MyFoods = lazy(() => import('./MyFoods'));
export default function Nutrition() {
  return <Routes>
    <Route index element={<Day />} /><Route path="add" element={<Add />} /><Route path="scan/:id?" element={<Scan />} />
    <Route path="recipes" element={<Recipes />} /><Route path="recipes/:id" element={<RecipePage />} /><Route path="foods" element={<MyFoods />} />
    <Route path="targets/*" element={<Targets />} /><Route path="*" element={<Navigate to="/nutrition" replace />} />
  </Routes>;
}
