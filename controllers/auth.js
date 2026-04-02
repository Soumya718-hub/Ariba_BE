const jwt = require('jsonwebtoken');
const axios = require('axios');
const https = require('https');
const { pool1,pool } = require("../config/dbConfig/db");
const { infoLog, errorLog } = require("../config/loggerConfig/logger");

// Main Login Function with RBAC
const login = async (req, res) => {
  try {
    if (!pool1) {
      return res.status(500).json({ error: "Database connection failed" });
    }

    let { emp_email, emp_password, emp_id } = req.body.userData || req.body;

    const route = req.originalUrl;
    const authToken = req.headers.authorization?.replace("Bearer ", "");
    
    // Check if this is a token-based login (has auth token AND no password)
    const isTokenAuth = authToken && !emp_password;

    console.log("========================================");
    console.log("Login Request");
    console.log("Auth Token present:", !!authToken);
    console.log("Auth Token preview:", authToken ? authToken.substring(0, 50) + "..." : "none");
    console.log("Password present:", !!emp_password);
    console.log("isTokenAuth:", isTokenAuth);
    console.log("Requested emp_id:", emp_id);
    console.log("Requested emp_email:", emp_email);
    console.log("========================================");

    // Token-based authentication with RBAC
    if (isTokenAuth) {
      // First, call RBAC API to get roles for the token user
      let rbacData = null;
      let rbacErrorDetails = null;

      try {
        const rbacUrl = process.env.RBAC_API_URL;
        console.log("Calling RBAC API:", rbacUrl);

        const instance = axios.create({
          httpsAgent: new https.Agent({ rejectUnauthorized: false }),
        });

        // The token in the header should identify the user
        const rbacResponse = await instance.get(
          rbacUrl,
          {
            headers: {
              Authorization: `Bearer ${authToken}`,
              'Content-Type': 'application/json',
            },
            timeout: 10000,
          }
        );

        console.log("RBAC API Status:", rbacResponse.status);
        console.log("RBAC API Response:", JSON.stringify(rbacResponse.data, null, 2));
        rbacData = rbacResponse.data;

      } catch (rbacError) {
        console.error("RBAC API Error:", rbacError.message);
        rbacErrorDetails = rbacError.message;
        if (rbacError.response) {
          console.error("Status:", rbacError.response.status);
          console.error("Data:", rbacError.response.data);
        }
        rbacData = null;
      }

      // If RBAC failed, return error
      if (!rbacData) {
        return res.status(401).json({
          success: false,
          message: "Failed to authenticate with RBAC",
          error: rbacErrorDetails
        });
      }

      // Extract employee ID from RBAC response
      let rbacEmployeeId = null;
      let roles = [];
      let roleDetails = [];
//extracting roles from the rbac
      if (rbacData && rbacData.associations && Array.isArray(rbacData.associations)) {
        const appName = process.env.RBAC_APPLICATION_NAME;
        console.log("Filtering for application:", appName);
        
        // Filter for AribaLogbook application
        const filteredAssociations = rbacData.associations.filter(
          (role) => role.application_name === appName && role.is_active === true
        );
        
        console.log("Filtered associations count:", filteredAssociations.length);
        
        if (filteredAssociations.length > 0) {
          // Get logged-in user ID from 
          rbacEmployeeId = filteredAssociations[0].employee_id;
          
          // Extract roles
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
          
          console.log("RBAC Employee ID:", rbacEmployeeId);
          console.log("Roles from RBAC:", roles);
        } else {
          console.log(`No roles found for AribaLogbook application`);
        }
      }

      // If no roles found, return unauthorized
      if (roles.length === 0) {
        return res.status(401).json({
          success: false,
          message: "User does not have any roles assigned for AribaLogbook application",
          rbacDetails: rbacData
        });
      }

      // Now fetch user details from master.emp using the employee ID from RBAC
      // (This ensures consistency - the user logging in is the same as the token user)
      const [rows] = await pool1.query(
        `SELECT emp_id, emp_name, emp_email, u_id, flag, status
         FROM master.emp
         WHERE emp_id = ?`,
        [rbacEmployeeId]
      );

      if (rows.length === 0) {
        console.log(`User ${rbacEmployeeId} not found in master.emp`);
        return res.status(401).json({
          success: false,
          message: "User not found in system",
        });
      }

      const user = rows[0];

      if (user.flag !== "Active" || user.status !== 1) {
        console.log(`User ${user.emp_id} is not active`);
        return res.status(401).json({
          success: false,
          message: "User account is not active",
        });
      }

      const userid = `${user.u_id}_${user.emp_id}`;

      // Generate JWT Token for your application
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

      // Prepare result object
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

      console.log(`Login successful | emp_id: ${user.emp_id} | roles: ${roles.join(', ')}`);

      // Filter RBAC details to only show AribaLogbook associations
      const filteredRbacData = {
        ...rbacData,
        associations: rbacData.associations.filter(
          (role) => role.application_name === process.env.RBAC_APPLICATION_NAME
        )
      };

      res.status(200).json({
        success: true,
        status: "success",
        userid,
        token,
        result: result,
        roles: roles,
        rbacDetails: filteredRbacData,
        source: "rbac",
        message: "Login successful via RBAC",
      });

    } else {
      // Password-based authentication - not supported in this flow
      return res.status(400).json({
        success: false,
        message: "Password login not supported. Please use RBAC authentication."
      });
    }

  } catch (err) {
    console.error("Unexpected Error:", err);
    return res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
};

module.exports = {
  login
};