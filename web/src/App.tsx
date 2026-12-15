import { lazy } from "react";
import { Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/app-shell";
import { NotFoundPage } from "@/pages/not-found-page";
import { OverviewPage } from "@/pages/overview-page";

const StandPage = lazy(() =>
  import("@/pages/stand-page").then((module) => ({ default: module.StandPage })),
);
const MqttPage = lazy(() =>
  import("@/pages/mqtt-page").then((module) => ({ default: module.MqttPage })),
);
const AnalyticsPage = lazy(() =>
  import("@/pages/analytics-page").then((module) => ({ default: module.AnalyticsPage })),
);
const LatheStandPage = lazy(() =>
  import("@/pages/lathe-stand-page").then((module) => ({ default: module.LatheStandPage })),
);
const HistoryPage = lazy(() =>
  import("@/pages/history-page").then((module) => ({ default: module.HistoryPage })),
);

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<OverviewPage />} />
        <Route path="stands/lathe" element={<LatheStandPage />} />
        <Route path="stands/:id" element={<StandPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="mqtt" element={<MqttPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
