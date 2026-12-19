import { useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import LivingEarthAtmosphere from "./components/LivingEarthAtmosphere";
import Shell from "./components/Shell";
import Landing from "./pages/Landing";
import Dashboard from "./pages/Dashboard";
import PollutionMap from "./pages/PollutionMap";
import WaterQuality from "./pages/WaterQuality";
import Intelligence from "./pages/Intelligence";
import Community from "./pages/Community";
import Explore from "./pages/Explore";
import Compare from "./pages/Compare";
import Indicators from "./pages/Indicators";
import Insights from "./pages/Insights";
import Reports from "./pages/Reports";
import Copilot from "./pages/Copilot";
import Forecast from "./pages/Forecast";
import EarlyWarning from "./pages/EarlyWarning";
import About from "./pages/About";
import NotFound from "./pages/NotFound";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);
  return null;
}

export default function App() {
  const { pathname } = useLocation();
  const heavy = pathname === "/explore" || pathname === "/map" || pathname === "/compare";
  return (
    <div className="grain min-h-screen bg-ink relative">
      <LivingEarthAtmosphere density={heavy ? "low" : "medium"} />
      <ScrollToTop />
      <Shell>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/map" element={<PollutionMap />} />
          <Route path="/water-quality" element={<WaterQuality />} />
          <Route path="/intelligence" element={<Intelligence />} />
          <Route path="/community" element={<Community />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/indicators" element={<Indicators />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/copilot" element={<Copilot />} />
          <Route path="/forecast" element={<Forecast />} />
          <Route path="/early-warning" element={<EarlyWarning />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Shell>
    </div>
  );
}
