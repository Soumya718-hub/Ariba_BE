require("dotenv").config();
const axios = require("axios");
const { infoLog, errorLog } = require("../config/loggerConfig/logger");

const getToken = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const response = await axios.post(
      "https://hr.hwtpl.com/AhanaApi/Ahana/GetToken",
      {
        EncKey1: process.env.EncKey1,
        EncKey2: process.env.EncKey2,
      },
      {
        headers: {
          "Content-Type": "application/json",
          Cookie: "ASP.NET_SessionId=im0vi4l3zk0tnkkbzzmalinv",
        },
      },
    );

    infoLog(endpoint, "HRMS token fetched successfully");

    return res.json(response.data);
  } catch (error) {
    errorLog(
      endpoint,
      `Failed to fetch HRMS token: ${error?.response?.data || error.message}`,
    );
    res.status(500).json({ error: error.message });
  }
};

const getAllAhanaEmplist = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const tokenResponse = await axios.post(
      "https://hr.hwtpl.com/AhanaApi/Ahana/GetToken",
      {
        EncKey1: process.env.EncKey1,
        EncKey2: process.env.EncKey2,
      },
      {
        headers: {
          "Content-Type": "application/json",
          Cookie: "ASP.NET_SessionId=im0vi4l3zk0tnkkbzzmalinv",
        },
      },
    );

    const token = tokenResponse.data.data[0].Table[0].Token;

    const employeeResponse = await axios.post(
      "https://hr.hwtpl.com/AhanaApi/Ahana/GetAllEmployeeData",
      {
        Token: token,
        UniqueId: "29293",
      },
      {
        headers: {
          "Content-Type": "application/json",
          Cookie: "ASP.NET_SessionId=im0vi4l3zk0tnkkbzzmalinv",
        },
      },
    );

    // Extract only required fields AND filter for active employees
    const simplifiedData = employeeResponse.data.data[0].rows
      .filter((employee) => employee.Employee_Status === "Active")
      .map((employee) => ({
        Employee_ID: employee.Employee_ID,
        Employee_Name: employee.Employee_Name,
        Name_of_Department: employee.Name_of_Department,
        Employee_Status: employee.Employee_Status,
        Reporting_Manager_Employee_ID: employee.Reporting_Manager_Employee_ID,
        Reporting_Manager_Name: employee.Reporting_Manager_Name,
      }))
      .sort((a, b) => a.Employee_Name.localeCompare(b.Employee_Name));

    infoLog(endpoint, `Successfully fetched ${simplifiedData.length} active employees from HRMS`);

    res.json({
      success: true,
      message: "",
      data: simplifiedData,
    });
  } catch (error) {
    errorLog(
      endpoint,
      `Failed to fetch HRMS employee list: ${error?.response?.data || error.message}`,
    );
    res.status(500).json({ success: false, error: error.message });
  }
};

module.exports ={
    getAllAhanaEmplist,
    getToken
}