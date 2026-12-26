// Change the product name here. Nothing else holds it.
export const APP_NAME = "Loomwork";
export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
export const googleOn = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const PROJECT_COLORS = ["teal", "blue", "plum", "rust", "olive", "slate"] as const;
