import { definePaywall } from "superwall/config";

export default definePaywall({
  name: "Skeeme Onboarding Trial",
  background: { light: "#F7F9FC", dark: "#000000" },
  presentation: { style: "fullscreen" },
  products: {
    monthly: "com.skeeme.app.pro_monthly",
  },
});
