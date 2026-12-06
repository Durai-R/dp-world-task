import mongoose from "mongoose";
import app from "./app.js";
import { config } from "./config.js";
import { recoverInterruptedJobs } from "./services/documentProcessingService.js";

await mongoose.connect(config.mongoUri);
await recoverInterruptedJobs();
app.listen(config.port, () => {
  console.log(`Document Intelligence is listening on http://localhost:${config.port}`);
});
