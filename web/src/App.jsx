import MapView from "./map/MapView";
import { ThemeProvider } from "./theme/ThemeProvider";

function App() {
  return (
    <ThemeProvider>
      <MapView />
    </ThemeProvider>
  );
}

export default App;
