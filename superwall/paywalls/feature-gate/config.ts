import { definePaywall } from "superwall/config";

export default definePaywall({
  name: "Skeeme Feature Gate",
  background: { light: "#F7F9FC", dark: "#000000" },
  presentation: {
    style: "drawer",
    drawer: {
      height: 76,
      cornerRadius: 32,
    },
  },
  products: {
    annual: "com.skeeme.app.pro_yearly",
    monthly: "com.skeeme.app.pro_monthly",
  },
});
