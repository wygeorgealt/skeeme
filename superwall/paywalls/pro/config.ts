import { definePaywall } from "superwall/config";

export default definePaywall({
  name: "Skeeme Upgrade",
  background: { light: "#F7F9FC", dark: "#000000" },
  presentation: { style: "fullscreen" },
  products: {
    monthly: "com.skeeme.app.pro_monthly",
    annual: "com.skeeme.app.pro_yearly",
  },
});
