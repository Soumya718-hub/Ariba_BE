const jwt = require('jsonwebtoken');
const axios = require('axios');
const https = require('node:https');
const { pool1,pool } = require("../config/dbConfig/db");
const { infoLog, errorLog } = require("../config/loggerConfig/logger");

// Helper function 1: Call RBAC API
const callRBACAPI = async (authToken) => {
  try {
    const rbacUrl = process.env.RBAC_API_URL;
    console.log("Calling RBAC API:", rbacUrl);

    const instance = axios.create({
      httpsAgent: new https.Agent({ rejectUnauthorized: false }),
    });

    const rbacResponse = await instance.get(rbacUrl, {
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      timeout: 10000,
    });

    console.log("RBAC API Status:", rbacResponse.status);
    return rbacResponse.data;
  } catch (rbacError) {
    console.error("RBAC API Error:", rbacError.message);
    return null;
  }
};

// Helper function 2: Extract roles from RBAC data
const extractRoles = (rbacData) => {
  let rbacEmployeeId = null;
  let roles = [];
  let roleDetails = [];

  if (!rbacData?.associations || !Array.isArray(rbacData.associations)) {
    return { rbacEmployeeId, roles, roleDetails };
  }

  const appName = process.env.RBAC_APPLICATION_NAME;
  const filteredAssociations = rbacData.associations.filter(
    (role) => role.application_name === appName && role.is_active === true
  );

  if (filteredAssociations.length > 0) {
    rbacEmployeeId = filteredAssociations[0].employee_id;
    
    filteredAssociations.forEach(role => {  
      roles.push(role.role_name);
      roleDetails.push({
        role_name: role.role_name,
        role_id: role.role_id,
        association_id: role.association_id,
        application_name: role.application_name,
        employee_id: role.employee_id
      });
    });
  }

  return { rbacEmployeeId, roles, roleDetails };
};

// Helper function 3: Get and validate user from database
const getUserFromDB = async (employeeId) => {
  const [rows] = await pool1.query(
    `SELECT emp_id, emp_name, emp_email, u_id, flag, status
     FROM master.emp
     WHERE emp_id = ?`,
    [employeeId]
  );

  if (rows.length === 0) {
    return { error: "User not found in system" };
  }

  const user = rows[0];
  if (user.flag !== "Active" || user.status !== 1) {
    return { error: "User account is not active" };
  }

  return { user };
};

// Helper function 4: Generate token and prepare response
const generateTokenAndResponse = (user, roles, roleDetails, rbacData) => {
  const token = jwt.sign(
    {
      emp_id: user.emp_id,
      emp_email: user.emp_email,
      emp_name: user.emp_name,
      role: roles
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

  const userid = `${user.u_id}_${user.emp_id}`;
  const result = roles.map((role, index) => ({
    emp_id: user.emp_id,
    emp_name: user.emp_name,
    emp_email: user.emp_email,
    designation: role,
    role_id: roleDetails[index]?.role_id || null,
    association_id: roleDetails[index]?.association_id || null,
    application_name: roleDetails[index]?.application_name || "AribaLogbook",
    status: 1
  }));

  const filteredRbacData = {
    ...rbacData,
    associations: rbacData.associations.filter(
      (role) => role.application_name === process.env.RBAC_APPLICATION_NAME
    )
  };

  return {
    success: true,
    status: "success",
    userid,
    token,
    result: result,
    roles: roles,
    rbacDetails: filteredRbacData,
    source: "rbac",
    message: "Login successful via RBAC",
  };
};

// Main Login Function with RBAC
const login = async (req, res) => {
  // Check database connection
  if (!pool1) {
    return res.status(500).json({ error: "Database connection failed" });
  }

  // Get login parameters
  const { emp_password } = req.body.userData || req.body;
  const authToken = req.headers.authorization?.replace("Bearer ", "");
  const isTokenAuth = authToken && !emp_password;

  console.log("Login Request - Auth Token present:", !!authToken);

  // Validate authentication type
  if (!isTokenAuth) {
    return res.status(400).json({
      success: false,
      message: "Password login not supported. Please use RBAC authentication."
    });
  }

  // Step 1: Authenticate with RBAC
  const rbacData = await callRBACAPI(authToken);
  if (!rbacData) {
    return res.status(401).json({
      success: false,
      message: "Failed to authenticate with RBAC"
    });
  }

  // Step 2: Extract roles from RBAC response
  const { rbacEmployeeId, roles, roleDetails } = extractRoles(rbacData);
  if (roles.length === 0) {
    return res.status(401).json({
      success: false,
      message: "User does not have any roles assigned for AribaLogbook application"
    });
  }

  // Step 3: Get user from database
  const userResult = await getUserFromDB(rbacEmployeeId);
  if (userResult.error) {
    return res.status(401).json({
      success: false,
      message: userResult.error
    });
  }

  // Step 4: Generate token and prepare response
  const response = generateTokenAndResponse(
    userResult.user, 
    roles, 
    roleDetails, 
    rbacData
  );

  console.log(`Login successful | emp_id: ${userResult.user.emp_id}`);
  res.status(200).json(response);
};

module.exports = {
  login
};