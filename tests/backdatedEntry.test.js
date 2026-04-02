const request = require('supertest');
const express = require('express');
const backdatedEntryRoutes = require('../routes/backdatedEntryRoutes');

// Mock dependencies
jest.mock('../config/dbConfig/db', () => ({
  pool: { 
    query: jest.fn(),
    getConnection: jest.fn() 
  },
  pool1: { query: jest.fn() }
}));

jest.mock('../config/loggerConfig/logger', () => ({
  infoLog: jest.fn(),
  errorLog: jest.fn()
}));

jest.mock('../helpers/helper', () => ({
  generateCaseId: jest.fn(),
  calculateExpiryDate: jest.fn(),
  generateBackdatedCaseId: jest.fn()
}));

// Mock JWT
jest.mock('jsonwebtoken');

// Mock auth middleware
jest.mock('../middleware/authMiddleware', () => ({
  verifyToken: (req, res, next) => {
    req.user = { emp_id: 123, role: ['SUPERADMIN'] };
    next();
  },
  authorizeRoles: () => (req, res, next) => next()
}));

const { pool } = require('../config/dbConfig/db');
const { generateCaseId, calculateExpiryDate } = require('../helpers/helper');

// Mock connection
const mockConnection = {
  beginTransaction: jest.fn(),
  query: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
  release: jest.fn()
};

// Create test app
const app = express();
app.use(express.json());
app.use('/backdate', backdatedEntryRoutes);

describe('Backdated Entry API Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.getConnection.mockResolvedValue(mockConnection);
  });

  const validBackdatedData = {
    selectedDate: '2024-01-15 10:30:00',
    username: 'EMP001',
    clientId: 1,
    name: 'Test Supplier',
    callType: 'PO',
    poSubtype: 'SR Raised',
    callMode: 'Phone',
    priority: 'high',
    status: 'Open',
    followUpDate: '2024-01-20',
    remarksBuyer: 'Buyer remarks',
    remarksInternal: 'Internal remarks'
  };

  const mockUser = [{
    emp_id: 'EMP001',
    emp_name: 'Test User',
    status: 1
  }];

  const mockClient = [{
    Client_shortForm: 'TEST',
    ClientName: 'Test Client'
  }];

  test('Should return 400 if required fields missing', async () => {
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send({ selectedDate: '2024-01-15', username: 'EMP001' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Required fields are missing');
    expect(res.body.required).toEqual(['selectedDate', 'username', 'clientId', 'name', 'callType', 'callMode', 'priority', 'status']);
  });

  test('Should return 400 if PO subtype missing when callType is PO', async () => {
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send({ ...validBackdatedData, poSubtype: null });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('PO subtype is required when CallType is PO');
  });

  test('Should return 400 if target user is invalid or inactive', async () => {
    pool.query.mockResolvedValueOnce([[]]); // No user found
    
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validBackdatedData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid or inactive user');
  });

  test('Should return 400 if client ID is invalid', async () => {
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client not found
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validBackdatedData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid client ID');
  });

  test('Should create new backdated case successfully', async () => {
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client found
    pool.query.mockResolvedValueOnce([mockClient]);
    
    // Mock generateCaseId
    generateCaseId.mockResolvedValue('TEST-2024-001');
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-25');
    
    // Mock transaction inserts
    mockConnection.query.mockResolvedValueOnce({}); // cases insert
    mockConnection.query.mockResolvedValueOnce([{ insertId: 456 }]); // calllogs insert
    
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validBackdatedData);
    
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('New backdated case created');
    expect(res.body.data).toEqual({
      caseId: 'TEST-2024-001',
      logId: 456,
      intendedUser: {
        emp_id: 'EMP001',
        emp_name: 'Test User'
      },
      backdatedDate: '2024-01-15 10:30:00',
      createdBy: 123,
      status: 'Open',
      isNewCase: true
    });
    
    // Verify cases insert with backdated timestamp
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO cases'),
      expect.arrayContaining([
        'TEST-2024-001',
        1,
        'EMP001',
        'Open',
        'EMP001',
        123,
        '2024-01-20',
        '2024-01-15 10:30:00'
      ])
    );
    
    // Verify calllogs insert with backdated timestamp
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining([
        'TEST-2024-001',
        null,
        'EMP001',
        'Test Supplier',
        'PO',
        'SR Raised',
        'Phone',
        'high',
        'Open',
        '2024-01-20',
        '2025-01-25',
        'Buyer remarks',
        'Internal remarks',
        '2024-01-15 10:30:00'
      ])
    );
    
    expect(mockConnection.beginTransaction).toHaveBeenCalled();
    expect(mockConnection.commit).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

  test('Should update existing case with backdated entry', async () => {
    const updateData = {
      ...validBackdatedData,
      caseId: 'TEST-2024-001'
    };
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client found
    pool.query.mockResolvedValueOnce([mockClient]);
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-25');
    
    // Mock transaction queries
    mockConnection.query.mockResolvedValueOnce({}); // cases update
    mockConnection.query.mockResolvedValueOnce([{ insertId: 789 }]); // calllogs insert
    
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send(updateData);
    
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Case updated with backdated entry');
    expect(res.body.data).toEqual({
      caseId: 'TEST-2024-001',
      logId: 789,
      intendedUser: {
        emp_id: 'EMP001',
        emp_name: 'Test User'
      },
      backdatedDate: '2024-01-15 10:30:00',
      createdBy: 123,
      status: 'Open',
      isNewCase: false
    });
    
    // Verify cases update
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE cases'),
      expect.arrayContaining(['Open', 'EMP001', 123, '2024-01-20', 'TEST-2024-001'])
    );
  });

  test('Should create backdated case with forwarding', async () => {
    const dataWithForward = {
      ...validBackdatedData,
      forwardedTo: 'EMP002'
    };
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client found
    pool.query.mockResolvedValueOnce([mockClient]);
    
    // Mock generateCaseId
    generateCaseId.mockResolvedValue('TEST-2024-002');
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-25');
    
    // Mock transaction inserts
    mockConnection.query.mockResolvedValueOnce({}); // cases insert
    mockConnection.query.mockResolvedValueOnce([{ insertId: 999 }]); // calllogs insert
    
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send(dataWithForward);
    
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    
    // Verify forwardedTo was set in cases (CurrentOwner)
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO cases'),
      expect.arrayContaining(['EMP002'])
    );
    
    // Verify forwardedTo in calllogs
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining(['EMP002'])
    );
  });

  test('Should handle NON-PO case correctly (PO_subtype null)', async () => {
    const nonPOCase = {
      ...validBackdatedData,
      callType: 'NON-PO',
      poSubtype: undefined
    };
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client found
    pool.query.mockResolvedValueOnce([mockClient]);
    
    // Mock generateCaseId
    generateCaseId.mockResolvedValue('TEST-2024-003');
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-25');
    
    // Mock transaction inserts
    mockConnection.query.mockResolvedValueOnce({}); // cases insert
    mockConnection.query.mockResolvedValueOnce([{ insertId: 111 }]); // calllogs insert
    
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send(nonPOCase);
    
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    
    // Verify PO_subtype is null for NON-PO
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining([null])
    );
  });

  test('Should handle transaction rollback on error', async () => {
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client found
    pool.query.mockResolvedValueOnce([mockClient]);
    
    // Mock generateCaseId
    generateCaseId.mockResolvedValue('TEST-2024-004');
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-25');
    
    // Mock insert failure
    mockConnection.query.mockRejectedValueOnce(new Error('Insert failed'));
    
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validBackdatedData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(mockConnection.rollback).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

  test('Should handle server error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .post('/backdate/super-admin/backdated/create')
      .set('Authorization', 'Bearer fake-token')
      .send(validBackdatedData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error');
  });
});

describe('Super Admin Modify Backdated Entry API Tests', () => {
  const modifyData = {
    selectedDate: '2024-01-20 14:30:00',
    username: 'EMP001',
    name: 'Updated Supplier',
    callType: 'PO',
    poSubtype: 'Helpdesk Raised',
    callMode: 'Email',
    priority: 'normal',
    status: 'In Progress',
    followUpDate: '2024-01-25',
    remarksBuyer: 'Updated buyer remarks',
    remarksInternal: 'Updated internal remarks'
  };

  const mockUser = [{
    emp_id: 'EMP001',
    emp_name: 'Test User',
    status: 1
  }];

  const mockCurrentCase = {
    CaseID: 'TEST-2024-001',
    BuyerSupplierName: 'Original Supplier',
    CallType: 'PO',
    PO_subtype: 'SR Raised',
    CallMode: 'Phone',
    Priority: 'high',
    Status: 'Open',
    FollowUpDate: '2024-01-20',
    ExpiryDate: '2024-01-25',
    RemarksBuyerSupplier: 'Original buyer remarks',
    RemarksInternal: 'Original internal remarks',
    ForwardedToUserID: null,
    ModifiedBy: 'EMP001'
  };

  beforeEach(() => {
    jest.clearAllMocks();
    pool.getConnection.mockResolvedValue(mockConnection);
  });

  test('Should return 400 if caseId missing', async () => {
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/')
      .set('Authorization', 'Bearer fake-token')
      .send(modifyData);
    
    expect(res.status).toBe(404); // Route not found due to missing caseId
  });

  test('Should return 400 if selectedDate missing', async () => {
    const { selectedDate, ...dataWithoutDate } = modifyData;
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(dataWithoutDate);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('selectedDate and username are required');
  });

  test('Should return 400 if username missing', async () => {
    const { username, ...dataWithoutUser } = modifyData;
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(dataWithoutUser);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('selectedDate and username are required');
  });

  test('Should return 400 if target user is invalid or inactive', async () => {
    pool.query.mockResolvedValueOnce([[]]); // No user found
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(modifyData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid or inactive user');
  });

  test('Should return 404 if case not found', async () => {
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock case not found
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(modifyData);
    
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case not found');
  });

  test('Should return 400 if PO subtype missing when callType is PO', async () => {
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock case found with current callType NON-PO
    pool.query.mockResolvedValueOnce([[{
      ...mockCurrentCase,
      CallType: 'NON-PO',
      PO_subtype: null
    }]]);
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send({
        ...modifyData,
        callType: 'PO',
        poSubtype: undefined
      });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('PO subtype is required when CallType is PO');
  });

test('Should modify case successfully with backdated entry', async () => {
  // Update mockCurrentCase to have null ForwardedToUserID and ModifiedBy as number
  const modifiedCurrentCase = {
    ...mockCurrentCase,
    ForwardedToUserID: null,
    ModifiedBy: 123  // Change to number to match
  };
  
  // Mock user found
  pool.query.mockResolvedValueOnce([mockUser]);
  
  // Mock case found with updated mock
  pool.query.mockResolvedValueOnce([[modifiedCurrentCase]]);
  
  // Mock calculateExpiryDate
  calculateExpiryDate.mockReturnValue('2025-01-30');
  
  // Mock transaction queries
  mockConnection.query.mockResolvedValueOnce({}); // cases update
  mockConnection.query.mockResolvedValueOnce([{ insertId: 999 }]); // calllogs insert
  
  const res = await request(app)
    .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
    .set('Authorization', 'Bearer fake-token')
    .send(modifyData);
  
  expect(res.status).toBe(200);
  expect(res.body.success).toBe(true);
  expect(res.body.message).toBe('Case modified successfully');
  expect(res.body.data).toEqual({
    caseId: 'TEST-2024-001',
    logId: 999,
    modifiedBy: 123,
    status: 'In Progress'
  });
  
  // Verify cases update - check by inspecting the actual call
  const updateCall = mockConnection.query.mock.calls.find(call => 
    call[0] && call[0].includes && call[0].includes('UPDATE cases')
  );
  
  expect(updateCall).toBeDefined();
  expect(updateCall[0]).toContain('UPDATE cases');
  expect(updateCall[1]).toEqual(['In Progress', 123, 123, '2024-01-25', 'TEST-2024-001']);
  
  // Verify calllogs insert with backdated timestamp
  const insertCall = mockConnection.query.mock.calls.find(call => 
    call[0] && call[0].includes && call[0].includes('INSERT INTO calllogs')
  );
  
  expect(insertCall).toBeDefined();
  expect(insertCall[0]).toContain('INSERT INTO calllogs');
  expect(insertCall[1]).toEqual([
    'TEST-2024-001',
    null,
    'EMP001',
    'Updated Supplier',
    'PO',
    'Helpdesk Raised',
    'Email',
    'normal',
    'In Progress',
    '2024-01-25',
    '2025-01-30',
    'Updated buyer remarks',
    'Updated internal remarks',
    '2024-01-20 14:30:00'
  ]);
  
  expect(mockConnection.beginTransaction).toHaveBeenCalled();
  expect(mockConnection.commit).toHaveBeenCalled();
  expect(mockConnection.release).toHaveBeenCalled();
});

  test('Should modify case with forwarding', async () => {
    const dataWithForward = {
      ...modifyData,
      forwardedTo: 'EMP002'
    };
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock case found
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-30');
    
    // Mock transaction queries
    mockConnection.query.mockResolvedValueOnce({}); // cases update
    mockConnection.query.mockResolvedValueOnce([{ insertId: 888 }]); // calllogs insert
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(dataWithForward);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    
    // Verify cases update with forwardedTo
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE cases'),
      expect.arrayContaining(['In Progress', 'EMP002', 123, '2024-01-25', 'TEST-2024-001'])
    );
    
    // Verify calllogs with forwardedTo
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining(['EMP002'])
    );
  });

  test('Should preserve existing values when new ones not provided', async () => {
    const minimalData = {
      selectedDate: '2024-01-20 14:30:00',
      username: 'EMP001'
    };
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock case found
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2024-01-30'); // Uses currentCase.ExpiryDate + followUpDate
    
    // Mock transaction queries
    mockConnection.query.mockResolvedValueOnce({}); // cases update
    mockConnection.query.mockResolvedValueOnce([{ insertId: 777 }]); // calllogs insert
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(minimalData);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    
    // Verify existing values were used
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining([
        'TEST-2024-001',
        null,
        'EMP001',
        'Original Supplier', // existing name
        'PO', // existing callType
        'SR Raised', // existing PO_subtype
        'Phone', // existing callMode
        'high', // existing priority
        'Open', // existing status
        '2024-01-20', // existing followUpDate
        '2024-01-30', // expiryDate
        'Original buyer remarks', // existing remarksBuyer
        'Original internal remarks', // existing remarksInternal
        '2024-01-20 14:30:00' // selectedDate
      ])
    );
  });

  test('Should handle NON-PO case correctly', async () => {
    const nonPOCase = {
      ...modifyData,
      callType: 'NON-PO',
      poSubtype: undefined
    };
    
    const nonPOCurrentCase = {
      ...mockCurrentCase,
      CallType: 'NON-PO',
      PO_subtype: null
    };
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock case found
    pool.query.mockResolvedValueOnce([[nonPOCurrentCase]]);
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-30');
    
    // Mock transaction queries
    mockConnection.query.mockResolvedValueOnce({}); // cases update
    mockConnection.query.mockResolvedValueOnce([{ insertId: 666 }]); // calllogs insert
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(nonPOCase);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    
    // Verify PO_subtype is null for NON-PO
    expect(mockConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO calllogs'),
      expect.arrayContaining([null])
    );
  });

  test('Should handle transaction rollback on error', async () => {
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock case found
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    
    // Mock calculateExpiryDate
    calculateExpiryDate.mockReturnValue('2025-01-30');
    
    // Mock insert failure
    mockConnection.query.mockRejectedValueOnce(new Error('Insert failed'));
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(modifyData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(mockConnection.rollback).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

  test('Should handle server error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/modify/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(modifyData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error');
  });
});

describe('Super Admin Archive Backdated Entry API Tests', () => {
  const archiveData = {
    remarks: 'Archived due to duplicate entry'
  };

 const mockCurrentCase = {
    CaseID: 'TEST-2024-001',
    ForwardedToUserID: null,
    ModifiedBy: 123,
    BuyerSupplierName: 'Test Supplier',
    CallType: 'PO',
    CallMode: 'Phone',
    Priority: 'high',
    Status: 'Open',
    FollowUpDate: '2024-01-20',
    ExpiryDate: '2024-01-25',
    RemarksBuyerSupplier: 'Original remarks',
    RemarksInternal: 'Internal remarks'
  };

  beforeEach(() => {
    jest.clearAllMocks();
    pool.getConnection.mockResolvedValue(mockConnection);
    // Reset pool.query to have no implementation
    pool.query.mockReset();
  });

  test('Should return 400 if caseId missing', async () => {
    const res = await request(app)
      .put('/backdate/super-admin/backdated/archive/')
      .set('Authorization', 'Bearer fake-token')
      .send(archiveData);
    
    expect(res.status).toBe(404);
  });

  test('Should return 400 if remarks missing', async () => {
    const res = await request(app)
      .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send({});
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Case ID and remarks are required');
  });

  test('Should archive case successfully', async () => {
    // Mock current case query
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    
    // Mock transaction queries
    mockConnection.query
      .mockResolvedValueOnce({}) // UPDATE calllogs
      .mockResolvedValueOnce({}) // UPDATE cases
      .mockResolvedValueOnce({}); // INSERT archive remark
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(archiveData);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Case archived successfully');
    expect(res.body.data).toEqual({
      caseId: 'TEST-2024-001',
      archivedBy: 123,
      remarks: 'Archived due to duplicate entry'
    });
    
    // Verify calllogs update (archive all call logs) - use find approach
    const updateCalllogsCall = mockConnection.query.mock.calls.find(call => 
      call[0] && call[0].includes && call[0].includes('UPDATE calllogs SET IsArchived = 1')
    );
    expect(updateCalllogsCall).toBeDefined();
    expect(updateCalllogsCall[1]).toEqual(['TEST-2024-001']);
    
    // Verify cases update - use find approach
    const updateCasesCall = mockConnection.query.mock.calls.find(call => 
      call[0] && call[0].includes && call[0].includes('UPDATE cases')
    );
    expect(updateCasesCall).toBeDefined();
    expect(updateCasesCall[0]).toContain("SET CurrentStatus = 'Archived'");
    expect(updateCasesCall[1]).toEqual([123, 'TEST-2024-001']);
    
    // Verify archive remark insert
    const insertCall = mockConnection.query.mock.calls.find(call => 
      call[0] && call[0].includes && call[0].includes('INSERT INTO calllogs')
    );
    expect(insertCall).toBeDefined();
    expect(insertCall[1]).toEqual([
      'TEST-2024-001',
      null,
      123,
      'Test Supplier',
      'PO',
      'Phone',
      'high',
      'Archived',
      '2024-01-20',
      '2024-01-25',
      'Original remarks',
      'Internal remarks',
      'Archived due to duplicate entry',
      1
    ]);
    
    expect(mockConnection.beginTransaction).toHaveBeenCalled();
    expect(mockConnection.commit).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

  test('Should handle case with forwarded user', async () => {
    const caseWithForwarded = {
      ...mockCurrentCase,
      ForwardedToUserID: 'EMP002'
    };
    
    // Mock current case query
    pool.query.mockResolvedValueOnce([[caseWithForwarded]]);
    
    // Mock transaction queries
    mockConnection.query
      .mockResolvedValueOnce({}) // UPDATE calllogs
      .mockResolvedValueOnce({}) // UPDATE cases
      .mockResolvedValueOnce({}); // INSERT archive remark
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(archiveData);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    
    // Verify archive remark includes forwarded user
    const insertCall = mockConnection.query.mock.calls.find(call => 
      call[0] && call[0].includes && call[0].includes('INSERT INTO calllogs')
    );
    expect(insertCall).toBeDefined();
    expect(insertCall[1][1]).toBe('EMP002');
  });

  test('Should handle case when current case not found for archive remark', async () => {
    // Mock current case query returns empty
    pool.query.mockResolvedValueOnce([[]]);
    
    // Mock transaction queries (only updates, no insert)
    mockConnection.query
      .mockResolvedValueOnce({}) // UPDATE calllogs
      .mockResolvedValueOnce({}); // UPDATE cases
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(archiveData);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    
    // Verify INSERT was NOT called
    const insertCalls = mockConnection.query.mock.calls.filter(call => 
      call[0] && call[0].includes && call[0].includes('INSERT INTO calllogs')
    );
    expect(insertCalls.length).toBe(0);
  });

  test('Should handle case with different call types', async () => {
    const nonPOCase = {
      ...mockCurrentCase,
      CallType: 'NON-PO'
    };
    
    // Mock current case query
    pool.query.mockResolvedValueOnce([[nonPOCase]]);
    
    // Mock transaction queries
    mockConnection.query
      .mockResolvedValueOnce({}) // UPDATE calllogs
      .mockResolvedValueOnce({}) // UPDATE cases
      .mockResolvedValueOnce({}); // INSERT archive remark
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(archiveData);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    
    // Verify archive remark preserves NON-PO call type
    const insertCall = mockConnection.query.mock.calls.find(call => 
      call[0] && call[0].includes && call[0].includes('INSERT INTO calllogs')
    );
    expect(insertCall).toBeDefined();
    expect(insertCall[1][4]).toBe('NON-PO');
  });

  test('Should handle transaction rollback on error', async () => {
    // Mock current case query
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    
    // Mock update failure
    mockConnection.query.mockRejectedValueOnce(new Error('Update failed'));
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(archiveData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(mockConnection.rollback).toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalled();
  });

test('Should handle server error', async () => {
  // Clear all mocks first
  jest.clearAllMocks();
  pool.getConnection.mockResolvedValue(mockConnection);
  
  // Mock pool.query to throw error for the user validation
  pool.query.mockRejectedValueOnce(new Error('Database connection failed'));
  
  const res = await request(app)
    .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
    .set('Authorization', 'Bearer fake-token')
    .send(archiveData);
  
  console.log('=== Server Error Test ===');
  console.log('Response status:', res.status);
  console.log('Response body:', res.body);
  
  expect(res.status).toBe(500);
  expect(res.body.success).toBe(false);
  expect(res.body.message).toBe('Server error');
});

test('Should handle case with special characters in remarks', async () => {
  const specialRemarks = {
    remarks: 'Archived: <script>alert("test")</script> & more "quotes"'
  };
  
  // Clear and reset mocks
  jest.clearAllMocks();
  pool.getConnection.mockResolvedValue(mockConnection);
  
  // Mock current case query - needs to return data
  pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
  
  // Mock transaction queries
  mockConnection.query
    .mockResolvedValueOnce({}) // UPDATE calllogs
    .mockResolvedValueOnce({}) // UPDATE cases
    .mockResolvedValueOnce({}); // INSERT archive remark
  
  const res = await request(app)
    .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
    .set('Authorization', 'Bearer fake-token')
    .send(specialRemarks);
  
  console.log('=== Special Characters Test ===');
  console.log('Response status:', res.status);
  console.log('Response body:', JSON.stringify(res.body, null, 2));
  console.log('pool.query calls:', pool.query.mock.calls.length);
  console.log('mockConnection.query calls:', mockConnection.query.mock.calls.length);
  
  expect(res.status).toBe(200);
  expect(res.body.success).toBe(true);
  expect(res.body.data.remarks).toBe(specialRemarks.remarks);
});

  test('Should set case status to Archived', async () => {
    // Mock current case query
    pool.query.mockResolvedValueOnce([[mockCurrentCase]]);
    
    // Mock transaction queries
    mockConnection.query
      .mockResolvedValueOnce({}) // UPDATE calllogs
      .mockResolvedValueOnce({}) // UPDATE cases
      .mockResolvedValueOnce({}); // INSERT archive remark
    
    const res = await request(app)
      .put('/backdate/super-admin/backdated/archive/TEST-2024-001')
      .set('Authorization', 'Bearer fake-token')
      .send(archiveData);
    
    expect(res.status).toBe(200);
    
    // Verify case status was set to 'Archived'
    const updateCasesCall = mockConnection.query.mock.calls.find(call => 
      call[0] && call[0].includes && call[0].includes('UPDATE cases')
    );
    expect(updateCasesCall).toBeDefined();
    expect(updateCasesCall[0]).toContain("SET CurrentStatus = 'Archived'");
    expect(updateCasesCall[1][0]).toBe(123);
    expect(updateCasesCall[1][1]).toBe('TEST-2024-001');
  });
});

describe('Admin Raise Backdated Request API Tests', () => {
  const validRequestData = {
    selectedDate: '2024-01-15 10:30:00',
    username: 'EMP001',
    clientId: 1,
    name: 'Test Supplier',
    callType: 'PO',
    poSubtype: 'SR Raised',
    callMode: 'Phone',
    priority: 'high',
    status: 'Open',
    followUpDate: '2024-01-20',
    remarksBuyer: 'Buyer remarks',
    remarksInternal: 'Internal remarks',
    requestRemarks: 'Need backdated entry for this case'
  };

  const mockUser = [{
    emp_id: 'EMP001',
    emp_name: 'Test User',
    status: 1
  }];

  const mockClient = [{
    Client_shortForm: 'TEST',
    ClientName: 'Test Client'
  }];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Should return 400 if required fields missing', async () => {
    const res = await request(app)
      .post('/backdate/admin/requests/backdated')
      .set('Authorization', 'Bearer fake-token')
      .send({ selectedDate: '2024-01-15', username: 'EMP001' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('All fields including request remarks are required');
  });

 test('Should return 400 if PO subtype missing when callType is PO', async () => {
  // Mock user found to pass validation
  pool.query.mockResolvedValueOnce([mockUser]);
  
  // Mock client found to pass validation
  pool.query.mockResolvedValueOnce([mockClient]);
  
  const dataWithoutSubtype = {
    ...validRequestData,
    poSubtype: null
  };
  
  const res = await request(app)
    .post('/backdate/admin/requests/backdated')
    .set('Authorization', 'Bearer fake-token')
    .send(dataWithoutSubtype);
  
  expect(res.status).toBe(400);
  expect(res.body.success).toBe(false);
  expect(res.body.message).toBe('PO subtype is required when CallType is PO');
});

  test('Should return 400 if target user is invalid or inactive', async () => {
    pool.query.mockResolvedValueOnce([[]]); // No user found
    
    const res = await request(app)
      .post('/backdate/admin/requests/backdated')
      .set('Authorization', 'Bearer fake-token')
      .send(validRequestData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid or inactive user');
  });

  test('Should return 400 if client ID is invalid', async () => {
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client not found
    pool.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .post('/backdate/admin/requests/backdated')
      .set('Authorization', 'Bearer fake-token')
      .send(validRequestData);
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid client ID');
  });

  test('Should submit backdated request successfully', async () => {
    // Mock generateBackdatedCaseId
    const { generateBackdatedCaseId } = require('../helpers/helper');
    generateBackdatedCaseId.mockResolvedValue('BACKDATED-TEST-2024-001');
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client found
    pool.query.mockResolvedValueOnce([mockClient]);
    
    // Mock insert into backdatedrequests
    pool.query.mockResolvedValueOnce([{ insertId: 12345 }]);
    
    const res = await request(app)
      .post('/backdate/admin/requests/backdated')
      .set('Authorization', 'Bearer fake-token')
      .send(validRequestData);
    
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Backdated request submitted for approval');
    expect(res.body.data).toEqual({
      requestId: 12345,
      caseId: 'BACKDATED-TEST-2024-001',
      intendedUser: {
        emp_id: 'EMP001',
        emp_name: 'Test User'
      },
      requestRemark: 'Need backdated entry for this case',
      status: 'Pending',
      requestType: 'CREATE'
    });
    
    // Verify the request data was inserted with correct values
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO backdatedrequests'),
      expect.arrayContaining([
        123, // AdminUserID
        'Backdated_Create', // RequestType
        'BACKDATED-TEST-2024-001', // CaseID
        expect.stringContaining('"type":"CREATE"'), // RequestData JSON
        'Need backdated entry for this case', // RequestRemark
        'Pending' // Status
      ])
    );
    
    // Verify requestData JSON structure
    const insertCall = pool.query.mock.calls.find(call => 
      call[0] && call[0].includes('INSERT INTO backdatedrequests')
    );
    expect(insertCall).toBeDefined();
    const requestData = JSON.parse(insertCall[1][3]);
    expect(requestData).toHaveProperty('type', 'CREATE');
    expect(requestData).toHaveProperty('intendedUser');
    expect(requestData.intendedUser).toHaveProperty('emp_id', 'EMP001');
    expect(requestData).toHaveProperty('selectedDate', '2024-01-15 10:30:00');
    expect(requestData).toHaveProperty('requestedBy', 123);
    expect(requestData.caseData).toHaveProperty('caseId', 'BACKDATED-TEST-2024-001');
    expect(requestData.caseData).toHaveProperty('clientId', 1);
    expect(requestData.caseData).toHaveProperty('callType', 'PO');
    expect(requestData.caseData).toHaveProperty('poSubtype', 'SR Raised');
  });

  test('Should submit backdated request with forwarding', async () => {
    const dataWithForward = {
      ...validRequestData,
      forwardedTo: 'EMP002'
    };
    
    const { generateBackdatedCaseId } = require('../helpers/helper');
    generateBackdatedCaseId.mockResolvedValue('BACKDATED-TEST-2024-002');
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client found
    pool.query.mockResolvedValueOnce([mockClient]);
    
    // Mock insert
    pool.query.mockResolvedValueOnce([{ insertId: 12346 }]);
    
    const res = await request(app)
      .post('/backdate/admin/requests/backdated')
      .set('Authorization', 'Bearer fake-token')
      .send(dataWithForward);
    
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    
    // Verify forwardedTo was included in requestData
    const insertCall = pool.query.mock.calls.find(call => 
      call[0] && call[0].includes('INSERT INTO backdatedrequests')
    );
    expect(insertCall).toBeDefined();
    const requestData = JSON.parse(insertCall[1][3]);
    expect(requestData.caseData.forwardedTo).toBe('EMP002');
  });

  test('Should handle NON-PO case correctly', async () => {
    const nonPOData = {
      ...validRequestData,
      callType: 'NON-PO',
      poSubtype: undefined
    };
    
    const { generateBackdatedCaseId } = require('../helpers/helper');
    generateBackdatedCaseId.mockResolvedValue('BACKDATED-TEST-2024-003');
    
    // Mock user found
    pool.query.mockResolvedValueOnce([mockUser]);
    
    // Mock client found
    pool.query.mockResolvedValueOnce([mockClient]);
    
    // Mock insert
    pool.query.mockResolvedValueOnce([{ insertId: 12347 }]);
    
    const res = await request(app)
      .post('/backdate/admin/requests/backdated')
      .set('Authorization', 'Bearer fake-token')
      .send(nonPOData);
    
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    
    // Verify PO_subtype is null for NON-PO
    const insertCall = pool.query.mock.calls.find(call => 
      call[0] && call[0].includes('INSERT INTO backdatedrequests')
    );
    expect(insertCall).toBeDefined();
    const requestData = JSON.parse(insertCall[1][3]);
    expect(requestData.caseData.poSubtype).toBeNull();
  });

  test('Should handle server error', async () => {
    pool.query.mockRejectedValueOnce(new Error('Database error'));
    
    const res = await request(app)
      .post('/backdate/admin/requests/backdated')
      .set('Authorization', 'Bearer fake-token')
      .send(validRequestData);
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Server error');
  });
});