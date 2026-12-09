// Featurebase messenger, booted once per page load in anonymous mode.
// The SDK reads the workspace's "General → Manage products" toggles and only
// shows the messenger when Support is enabled there. It loads its runtime
// (do.featurebase.app/js/sdk.js) by itself, so no extra <script> tag is needed.
import Featurebase from "/assets/vendor/featurebase-js-1.1.0.js";

try {
  // Brand color, logo and name come from the Featurebase dashboard; the
  // runtime ignores color options passed here.
  Featurebase({ appId: "6b18cd664ddb38a70eda8e6f" });
} catch (error) {
  // Support chat must never break the page.
  console.error("[featurebase]", error);
}
