import { definePaywall } from "superwall/config";

export default definePaywall({
  name: "Skeeme Upgrade",
  background: { light: "#F7F9FC", dark: "#000000" },
  presentation: { style: "fullscreen" },
  products: {
    annual: "com.skeeme.app.pro_yearly",
    monthly: "com.skeeme.app.pro_monthly",
  },
});
