import express from "express";
import { createApp } from "./api/src/app.js";

const app = createApp();
app.locals.framework = express;
export default app;
