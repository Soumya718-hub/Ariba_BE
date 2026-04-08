const { pool, pool2 } = require("../config/dbConfig/db");
const { infoLog, errorLog } = require("../config/loggerConfig/logger");

const {
  validateShortForm,
  checkCustomerExists 
} = require("../helpers/helper");


// 1. Add role to employee
const addRoleToEmployee = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { emp_id, role_name } = req.body;

    if (!emp_id || !role_name) {
      errorLog(endpoint, "Employee ID or role name missing for add role");
      
      return res.status(400).json({
        success: false,
        message: "Employee ID and role name are required"
      });
    }

    // Check if employee exists in master.emp table
    const [empRows] = await pool.query(
      `SELECT emp_id, emp_name FROM master.emp WHERE emp_id = ?`,
      [emp_id]
    );

    if (empRows.length === 0) {
      errorLog(endpoint, `Employee not found in master database: ${emp_id}`);
      
      return res.status(404).json({
        success: false,
        message: "Employee not found in master database"
      });
    }

    const emp_name = empRows[0].emp_name;

    // Check if role already exists for this employee
    const [existingRole] = await pool.query(
      `SELECT * FROM roles WHERE emp_id = ?`,
      [emp_id]
    );

    if (existingRole.length > 0) {
      errorLog(endpoint, `Employee ${emp_id} already has a role assigned: ${existingRole[0].role_name}`);
      
      return res.status(400).json({
        success: false,
        message: "Employee already has a role assigned"
      });
    }

    // Insert new role
    const [result] = await pool.query(
      `INSERT INTO roles (emp_id, emp_name, role_name, active_status) 
       VALUES (?, ?, ?, 1)`,
      [emp_id, emp_name, role_name]
    );

    infoLog(endpoint, `Role '${role_name}' assigned to employee ${emp_id} (${emp_name}) successfully`);

    res.status(201).json({
      success: true,
      message: "Role assigned successfully",
      data: {
        role_id: result.insertId,
        emp_id,
        emp_name,
        role_name,
        active_status: 1
      }
    });

  } catch (error) {
    errorLog(endpoint, `Add role failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 2. Edit employee role
const editEmployeeRole = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { emp_id } = req.params;
    const { role_name } = req.body;

    if (!emp_id || !role_name) {
      errorLog(endpoint, "Employee ID or role name missing for edit role");
      
      return res.status(400).json({
        success: false,
        message: "Employee ID and role name are required"
      });
    }

    // Check if employee exists in roles table
    const [existingRole] = await pool.query(
      `SELECT * FROM roles WHERE emp_id = ?`,
      [emp_id]
    );

    if (existingRole.length === 0) {
      errorLog(endpoint, `Employee role not found for ID: ${emp_id}`);
      
      return res.status(404).json({
        success: false,
        message: "Employee role not found"
      });
    }

    const currentRole = existingRole[0].role_name;
    const emp_name = existingRole[0].emp_name;
    const activeStatus = existingRole[0].active_status;

    // Check if employee is inactive (active_status = 0)
    if (activeStatus === 0) {
      errorLog(endpoint, `Cannot edit role for inactive employee: ${emp_id}`);
      
      return res.status(400).json({
        success: false,
        message: "Cannot edit role for inactive employee. Please activate the employee first."
      });
    }

    // Check if new role is same as current role
    if (currentRole.toUpperCase() === role_name.toUpperCase()) {
      errorLog(endpoint, `Employee ${emp_id} already has the role: ${currentRole}`);
      
      return res.status(400).json({
        success: false,
        message: `Employee already has the role: ${currentRole}`
      });
    }

    // Update role
    await pool.query(
      `UPDATE roles SET role_name = ?, updated_at = CURRENT_TIMESTAMP WHERE emp_id = ?`,
      [role_name, emp_id]
    );

    infoLog(endpoint, `Role for employee ${emp_id} (${emp_name}) updated from '${currentRole}' to '${role_name}'`);

    res.status(200).json({
      success: true,
      message: "Role updated successfully",
      data: {
        emp_id,
        old_role: currentRole,
        new_role: role_name,
        active_status: activeStatus
      }
    });

  } catch (error) {
    errorLog(endpoint, `Edit role failed for employee ${req.params.emp_id}: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};



// 3. Toggle employee active status (active ↔ inactive)
const toggleEmployeeStatus = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { emp_id } = req.params;

    if (!emp_id) {
      errorLog(endpoint, "Employee ID missing for status toggle");
      
      return res.status(400).json({
        success: false,
        message: "Employee ID is required"
      });
    }

    // Check if employee exists in roles table
    const [existingRole] = await pool.query(
      `SELECT * FROM roles WHERE emp_id = ?`,
      [emp_id]
    );

    if (existingRole.length === 0) {
      errorLog(endpoint, `Employee role not found for ID: ${emp_id}`);
      
      return res.status(404).json({
        success: false,
        message: "Employee role not found"
      });
    }

    const currentStatus = existingRole[0].active_status;
    const newStatus = currentStatus === 1 ? 0 : 1;
    const statusText = newStatus === 1 ? "activated" : "deactivated";

    // Toggle active_status
    await pool.query(
      `UPDATE roles SET active_status = ?, updated_at = CURRENT_TIMESTAMP WHERE emp_id = ?`,
      [newStatus, emp_id]
    );

    infoLog(endpoint, `Employee ${emp_id} (${existingRole[0].emp_name}) ${statusText} successfully (Status changed from ${currentStatus} to ${newStatus})`);

    res.status(200).json({
      success: true,
      message: `Employee ${statusText} successfully`,
      data: {
        emp_id,
        emp_name: existingRole[0].emp_name,
        role_name: existingRole[0].role_name,
        previous_status: currentStatus,
        current_status: newStatus
      }
    });

  } catch (error) {
    errorLog(endpoint, `Toggle employee status failed for ${req.params.emp_id}: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 4. Remove employee from roles table (delete)
const removeEmployeeFromRoles = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { emp_id } = req.params;

    if (!emp_id) {
      errorLog(endpoint, "Employee ID missing for role removal");
      
      return res.status(400).json({
        success: false,
        message: "Employee ID is required"
      });
    }

    // Check if employee exists in roles table
    const [existingRole] = await pool.query(
      `SELECT * FROM roles WHERE emp_id = ?`,
      [emp_id]
    );

    if (existingRole.length === 0) {
      errorLog(endpoint, `Employee role not found for removal: ${emp_id}`);
      
      return res.status(404).json({
        success: false,
        message: "Employee role not found"
      });
    }

    const emp_name = existingRole[0].emp_name;
    const role_name = existingRole[0].role_name;

    // Delete from roles table
    await pool.query(
      `DELETE FROM roles WHERE emp_id = ?`,
      [emp_id]
    );

    infoLog(endpoint, `Employee ${emp_id} (${emp_name}) with role '${role_name}' removed from roles table`);

    res.status(200).json({
      success: true,
      message: "Employee removed from roles successfully",
      data: {
        emp_id,
        emp_name: emp_name
      }
    });

  } catch (error) {
    errorLog(endpoint, `Remove employee from roles failed for ${req.params.emp_id}: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 5. Get all employees in roles table
const getAllRoles = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const [rows] = await pool.query(
      `SELECT 
        role_id,
        emp_id,
        emp_name,
        role_name,
        active_status,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') as created_at,
        DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') as updated_at
      FROM roles
      ORDER BY emp_name ASC`
    );

    if (rows.length === 0) {
      infoLog(endpoint, "No roles found - returning empty array");
    } else {
      infoLog(endpoint, `Successfully retrieved ${rows.length} roles`);
    }

    res.status(200).json({
      success: true,
      message: "Roles retrieved successfully",
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get all roles failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// ==================== CLIENT MANAGEMENT APIS ====================

// 1. Add new client - clientName must exist in ahana_pilot.customer
const addClient = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { clientName, shortForm } = req.body;

    if (!clientName || !shortForm) {
      errorLog(endpoint, "Client name or short form missing");
      
      return res.status(400).json({
        success: false,
        message: "Client name and short form are required"
      });
    }

    // Validate shortform format (exactly 3 alphabets)
    if (!validateShortForm(shortForm)) {
      errorLog(endpoint, `Invalid shortform format: ${shortForm}`);
      
      return res.status(400).json({
        success: false,
        message: "Short form must be exactly 3 alphabetic characters (A-Z, a-z)"
      });
    }

    // ✅ Check if client name exists in ahana_pilot.customer
    const customerExists = await checkCustomerExists(clientName);
    
    if (!customerExists) {
      errorLog(endpoint, `Client name '${clientName}' not found in customer master`);
      
      return res.status(400).json({
        success: false,
        message: `Client name '${clientName}' is not a valid customer. Please select from the customer list.`
      });
    }

    // Check if client name already exists in aribalogbook clients table
    const [existingClientName] = await pool.query(
      `SELECT ClientID, ClientName FROM aribalogbook.clients WHERE ClientName = ?`,
      [clientName]
    );

    if (existingClientName.length > 0) {
      errorLog(endpoint, `Client name '${clientName}' already exists`);
      
      return res.status(400).json({
        success: false,
        message: `Client name '${clientName}' already exists`
      });
    }

    // Check if short form already exists
    const [existingShortForm] = await pool.query(
      `SELECT ClientID, Client_shortForm FROM aribalogbook.clients WHERE Client_shortForm = ?`,
      [shortForm.toUpperCase()]
    );

    if (existingShortForm.length > 0) {
      errorLog(endpoint, `Short form ${shortForm} already exists`);
      
      return res.status(400).json({
        success: false,
        message: `Short form '${shortForm}' already exists`
      });
    }

    // Insert new client
    const [result] = await pool.query(
      `INSERT INTO aribalogbook.clients (ClientName, Client_shortForm) VALUES (?, ?)`,
      [clientName, shortForm.toUpperCase()]
    );

    // Success Log
    infoLog(endpoint, `Client added successfully: ${clientName} (${shortForm})`);

    res.status(201).json({
      success: true,
      message: "Client added successfully",
      data: {
        clientId: result.insertId,
        clientName: clientName,
        shortForm: shortForm.toUpperCase()
      }
    });

  } catch (error) {
    errorLog(endpoint, `Add client failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 2. Edit client - ONLY shortForm can be edited, clientName cannot be changed
const editClient = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { clientId } = req.params;
    const { shortForm } = req.body; // ✅ Only shortForm is allowed, no clientName

    if (!clientId) {
      errorLog(endpoint, "Client ID missing");
      
      return res.status(400).json({
        success: false,
        message: "Client ID is required"
      });
    }

    if (!shortForm) {
      errorLog(endpoint, "Short form missing for edit");
      
      return res.status(400).json({
        success: false,
        message: "Short form is required for update"
      });
    }

    // Validate shortform format (exactly 3 alphabets)
    if (!validateShortForm(shortForm)) {
      errorLog(endpoint, `Invalid shortform format: ${shortForm}`);
      
      return res.status(400).json({
        success: false,
        message: "Short form must be exactly 3 alphabetic characters (A-Z, a-z)"
      });
    }

    // Check if client exists
    const [existingClient] = await pool.query(
      `SELECT ClientID, ClientName, Client_shortForm FROM aribalogbook.clients WHERE ClientID = ?`,
      [clientId]
    );

    if (existingClient.length === 0) {
      errorLog(endpoint, `Client not found with ID: ${clientId}`);
      
      return res.status(404).json({
        success: false,
        message: "Client not found"
      });
    }

    const currentClient = existingClient[0];
    const finalShortForm = shortForm.toUpperCase();

    // Check if short form already exists (if being changed)
    if (finalShortForm !== currentClient.Client_shortForm) {
      const [shortFormCheck] = await pool.query(
        `SELECT ClientID FROM aribalogbook.clients WHERE Client_shortForm = ? AND ClientID != ?`,
        [finalShortForm, clientId]
      );

      if (shortFormCheck.length > 0) {
        errorLog(endpoint, `Short form '${shortForm}' already exists`);
        
        return res.status(400).json({
          success: false,
          message: `Short form '${shortForm}' already exists`
        });
      }
    }

    // Check if no changes detected
    if (finalShortForm === currentClient.Client_shortForm) {
      errorLog(endpoint, "No changes detected for client update");
      
      return res.status(400).json({
        success: false,
        message: "No changes detected"
      });
    }

    // Update only short form (client name remains unchanged)
    await pool.query(
      `UPDATE aribalogbook.clients SET Client_shortForm = ?, updated_at = CURRENT_TIMESTAMP WHERE ClientID = ?`,
      [finalShortForm, clientId]
    );

    // Success Log
    infoLog(endpoint, `Client short form updated successfully for ${currentClient.ClientName} to ${finalShortForm}`);

    // Get updated client details
    const [updatedClient] = await pool.query(
      `SELECT ClientID, ClientName, Client_shortForm FROM aribalogbook.clients WHERE ClientID = ?`,
      [clientId]
    );

    res.status(200).json({
      success: true,
      message: "Client updated successfully",
      data: {
        clientId: Number.parseInt(clientId),
        clientName: updatedClient[0].ClientName,
        shortForm: updatedClient[0].Client_shortForm
      }
    });

  } catch (error) {
    errorLog(endpoint, `Edit client failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 3. Delete client (remove from table)
const deleteClient = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const { clientId } = req.params;

    if (!clientId) {
      errorLog(endpoint, "Client ID missing");
      
      return res.status(400).json({
        success: false,
        message: "Client ID is required"
      });
    }

    // Check if client exists
    const [existingClient] = await pool.query(
      `SELECT ClientID, ClientName FROM clients WHERE ClientID = ?`,
      [clientId]
    );

    if (existingClient.length === 0) {
      errorLog(endpoint, `Client not found with ID: ${clientId}`);
      
      return res.status(404).json({
        success: false,
        message: "Client not found"
      });
    }

    // Check if client has any cases
    const [caseCount] = await pool.query(
      `SELECT COUNT(*) as count FROM cases WHERE ClientID = ?`,
      [clientId]
    );

    if (caseCount[0].count > 0) {
      errorLog(endpoint, `Cannot delete client ${clientId} - has ${caseCount[0].count} cases`);
      
      return res.status(400).json({
        success: false,
        message: `Cannot delete client. There are ${caseCount[0].count} cases associated with this client.`
      });
    }

    // Delete client
    await pool.query(
      `DELETE FROM clients WHERE ClientID = ?`,
      [clientId]
    );

    // Success Log
    infoLog(endpoint, `Client deleted successfully: ${existingClient[0].ClientName}`);

    res.status(200).json({
      success: true,
      message: "Client deleted successfully",
      data: {
        clientId: Number.parseInt(clientId),
        clientName: existingClient[0].ClientName
      }
    });

  } catch (error) {
    errorLog(endpoint, `Delete client failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

// 4. Get all clients
const getAllClients = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const [rows] = await pool.query(
      `SELECT 
        ClientID,
        ClientName,
        Client_shortForm as shortForm,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') as created_at,
        DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') as updated_at,
        (SELECT COUNT(*) FROM cases WHERE ClientID = clients.ClientID) as case_count
      FROM clients
      ORDER BY ClientName ASC`
    );

    if (rows.length === 0) {
      infoLog(endpoint, "No clients found");
      
      return res.status(200).json({
        success: true,
        message: "No clients found",
        count: 0,
        data: []
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${rows.length} clients`);

    res.status(200).json({
      success: true,
      message: "Clients retrieved successfully",
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get all clients failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};

//get all customer from ahana_pilot
const getAllCustomers = async (req, res) => {
  const endpoint = req.originalUrl;

  try {
    const [rows] = await pool2.query(
      `SELECT 
        id,
        name,
        DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') as created_at,
        DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') as updated_at
      FROM customer
      ORDER BY name ASC`
    );

    // Check if customers exist
    if (rows.length === 0) {
      infoLog(endpoint, "No customers found");
      
      return res.status(200).json({
        success: true,
        message: "No customers found",
        count: 0,
        data: []
      });
    }

    // Success Log
    infoLog(endpoint, `Successfully retrieved ${rows.length} customers`);

    res.status(200).json({
      success: true,
      message: "Customers retrieved successfully",
      count: rows.length,
      data: rows
    });

  } catch (error) {
    errorLog(endpoint, `Get all customers failed: ${error.message}`);
    
    res.status(500).json({
      success: false,
      message: "Server error while fetching customers",
      error: error.message
    });
  }
};






module.exports = {
  addRoleToEmployee,
  editEmployeeRole,
  toggleEmployeeStatus, 
  removeEmployeeFromRoles,
  getAllRoles,
  addClient,
  editClient,
  deleteClient,
  getAllClients,
  getAllCustomers
};