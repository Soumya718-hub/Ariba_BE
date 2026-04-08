const { pool, pool1 } = require("../config/dbConfig/db");

// Helper: Generate Case ID
const generateCaseId = async (clientShortName) => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.toLocaleString("default", { month: "short" });

  // Check existing cases in cases table
  const [existingCases] = await pool.query(
    `SELECT CaseID 
     FROM cases 
     WHERE CaseID LIKE ? 
     ORDER BY CaseID DESC 
     LIMIT 1`,
    [`${clientShortName}-${year}-${month}-%`]
  );

  // Check pending backdated requests (to avoid duplicates)
  const [pendingRequests] = await pool.query(
    `SELECT CaseID 
     FROM backdatedrequests 
     WHERE CaseID LIKE ? 
       AND RequestType = 'Backdated_Create'
       AND Status = 'Pending'
     ORDER BY CaseID DESC 
     LIMIT 1`,
    [`${clientShortName}-${year}-${month}-%`]
  );

  let maxSequence = 0;

  // Get max sequence from cases table
  if (existingCases.length > 0) {
    const lastSeq = Number.parseInt(existingCases[0].CaseID.split("-")[3]);
    maxSequence = Math.max(maxSequence, lastSeq);
  }

  // Get max sequence from pending backdated requests
  if (pendingRequests.length > 0) {
    const lastSeq = Number.parseInt(pendingRequests[0].CaseID.split("-")[3]);
    maxSequence = Math.max(maxSequence, lastSeq);
  }

  const sequence = maxSequence + 1;
  const paddedSeq = String(sequence).padStart(3, "0");
  return `${clientShortName}-${year}-${month}-${paddedSeq}`;
};
// Helper: Generate Case ID for Backdated Requests (based on backdatedrequests table)
const generateBackdatedCaseId = async (clientShortName) => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.toLocaleString("default", { month: "short" });

  // First, check existing cases in cases table
  const [existingCases] = await pool.query(
    `SELECT CaseID 
     FROM cases 
     WHERE CaseID LIKE ? 
     ORDER BY CaseID DESC 
     LIMIT 1`,
    [`${clientShortName}-${year}-${month}-%`]
  );

  // Then, check pending backdated requests
  const [pendingRequests] = await pool.query(
    `SELECT CaseID 
     FROM backdatedrequests 
     WHERE CaseID LIKE ? 
       AND RequestType = 'Backdated_Create'
       AND Status IN ('Pending', 'Approved')
     ORDER BY CaseID DESC 
     LIMIT 1`,
    [`${clientShortName}-${year}-${month}-%`]
  );

  let maxSequence = 0;

  // Get max sequence from cases table
  if (existingCases.length > 0) {
    const lastSeq = Number.parseInt(existingCases[0].CaseID.split("-")[3]);
    maxSequence = Math.max(maxSequence, lastSeq);
  }

  // Get max sequence from pending backdated requests
  if (pendingRequests.length > 0) {
    const lastSeq = Number.parseInt(pendingRequests[0].CaseID.split("-")[3]);
    maxSequence = Math.max(maxSequence, lastSeq);
  }

  const sequence = maxSequence + 1;
  const paddedSeq = String(sequence).padStart(3, "0");
  return `${clientShortName}-${year}-${month}-${paddedSeq}`;
};

// Helper: Validate if user exists in emp table
const calculateExpiryDate = (followUpDate) => {
  if (!followUpDate) return null;
  
  const expiryDate = new Date(followUpDate);
  expiryDate.setDate(expiryDate.getDate() + 7);
  // Format as YYYY-MM-DD for MySQL
  return expiryDate.toISOString().split('T')[0];
};

const checkCasePermission = async (caseId, userId) => {
  // Get the current owner from cases table
  const [rows] = await pool.query(
    `SELECT c.CurrentOwner, c.CreatedBy 
     FROM cases c
     WHERE c.CaseID = ?`,
    [caseId]
  );

  if (rows.length === 0) {
    return { hasPermission: false, message: "Case not found" };
  }

  const caseData = rows[0];
  
  // Only the current owner can transfer the case
  if (caseData.CurrentOwner === userId) {
    return { 
      hasPermission: true, 
      currentOwner: caseData.CurrentOwner,
      role: 'owner'
    };
  } else {
    return { 
      hasPermission: false, 
      message: "Only the current owner can edit this case." 
    };
  }
};
// Helper function to validate shortform
const validateShortForm = (shortForm) => {
  // Check if shortform is exactly 3 characters and contains only alphabets
  const regex = /^[A-Za-z]{3}$/;
  return regex.test(shortForm);
};


// Helper function to check if customer exists in ahana_pilot
const checkCustomerExists = async (customerName) => {
  const [rows] = await pool.query(
    `SELECT id, name FROM ahana_pilot.customer WHERE name = ?`,
    [customerName]
  );
  return rows.length > 0;
};

const getHighlightStatus = (expiryDate) => {
  if (!expiryDate) return 'normal';
  
  const today = new Date();
  const expiry = new Date(expiryDate);
  const diffDays = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));
  
  if (diffDays <= 2 && diffDays >= 0) return 'warning';
  if (diffDays < 0) return 'overdue';
  return 'normal';
};


module.exports ={
    generateCaseId ,
    calculateExpiryDate,
    checkCasePermission,
    validateShortForm,
    generateBackdatedCaseId ,
    checkCustomerExists,
    getHighlightStatus 



}
