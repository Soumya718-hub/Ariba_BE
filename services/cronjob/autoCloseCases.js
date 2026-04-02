const cron = require('node-cron');
const { pool } = require('../../config/dbConfig/db');



// Function to auto-close expired cases
const autoCloseExpiredCases = async () => {
  let connection;
  try {
    console.log('Running auto-close expired cases job at:', new Date().toISOString());
    
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // Find cases that are expired and still open
    const [expiredCases] = await connection.query(`
      SELECT 
        c.CaseID,
        c.CurrentOwner,
        cl.BuyerSupplierName,
        cl.CallType,
        cl.PO_subtype,
        cl.CallMode,
        cl.Priority,
        cl.FollowUpDate,
        cl.ExpiryDate,
        cl.RemarksBuyerSupplier,
        cl.RemarksInternal
      FROM cases c
      JOIN (
        SELECT * FROM calllogs 
        WHERE (CaseID, created_at) IN (
          SELECT CaseID, MAX(created_at)
          FROM calllogs
          GROUP BY CaseID
        )
      ) cl ON c.CaseID = cl.CaseID
      WHERE c.CurrentStatus NOT IN ('Closed', 'Resolved', 'Archived')
        AND cl.ExpiryDate <= CURDATE()
        AND cl.IsArchived = 0
    `);

    console.log(`Found ${expiredCases.length} expired cases to close`);

    // Process each expired case
    for (const case_ of expiredCases) {
      // Insert a new call log for the auto-close action
      await connection.query(
        `INSERT INTO calllogs (
          CaseID, ModifiedBy, BuyerSupplierName,
          CallType, PO_subtype, CallMode, Priority, Status, FollowUpDate,
          ExpiryDate, RemarksBuyerSupplier, RemarksInternal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          case_.CaseID,// Keep same owner
          case_.CurrentOwner, // System user
          case_.BuyerSupplierName,
          case_.CallType,
          case_.PO_subtype,
          case_.CallMode,
          case_.Priority,
          'Closed', // New status
          case_.FollowUpDate,
          case_.ExpiryDate,
          case_.RemarksBuyerSupplier,
          case_.RemarksInternal
        ]
      );

      // Update the cases table
      await connection.query(
        `UPDATE cases 
         SET CurrentStatus = 'Closed',
             LastUpdatedBy = 'SYSTEM',
             updated_at = CURRENT_TIMESTAMP
         WHERE CaseID = ?`,
        [case_.CaseID]
      );

      console.log(`Auto-closed case: ${case_.CaseID}`);
    }

    await connection.commit();
    console.log('Auto-close job completed successfully');

  } catch (error) {
    console.error('Error in auto-close job:', error);
    if (connection) {
      await connection.rollback();
    }
  } finally {
    if (connection) {
      connection.release();
    }
  }
};

// Schedule the job to run daily at 2:00 AM
const startAutoCloseJob = () => {
  // Runs every day at 2:00 AM
  cron.schedule('0 2 * * *', async () => {
    await autoCloseExpiredCases();
  }, {
    scheduled: true,
    timezone: "Asia/Kolkata" // Set your timezone
  });

  console.log('Auto-close job scheduled to run daily at 2 AM');
  
  
};

module.exports = { startAutoCloseJob, autoCloseExpiredCases };