require("dotenv").config();
const swaggerUi = require("swagger-ui-express")
const authRoutes = require("./routes/auth")
const caseRoutes = require("./routes/caseRoutes")
const backdateRoutes = require("./routes/backdatedEntryRoutes")
const dashboardRoutes = require("./routes/dashboardRoutes")
const reportRoutes = require("./routes/reportRoutes")
const hrms = require("./routes/hrms")
const roles = require("./routes/userManagementRoutes")
const { startAutoCloseJob } = require('./services/cronjob/autoCloseCases');
var cors = require("cors");


const express = require("express")
const swaggerSpec = require("./config/swaggerConfig/swagger");




const app = express()
app.use(cors());
app.get("/", (req, res) => {
  res.send("Hello" );
});

app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.use("/cases", caseRoutes);
app.use("/backdate", backdateRoutes);
app.use("/dashboard",dashboardRoutes)
app.use("/reports",reportRoutes)
app.use('/api/hrms',hrms)
app.use("/userMangement",roles)

const PORT = process.env.PORT || 5000
app.listen(PORT,()=>{
    console.log("server is running at the ", PORT)
    startAutoCloseJob(); 
    console.log("Auto-close cron job scheduled");
})