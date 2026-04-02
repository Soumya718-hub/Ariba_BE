const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const authRoutes = require('../routes/auth');

// Mock axios for RBAC API calls
jest.mock('axios');

// Mock dependencies
jest.mock('jsonwebtoken');
jest.mock('../config/dbConfig/db', () => ({
  pool1: { query: jest.fn() },
  pool: { query: jest.fn() }
}));
jest.mock('../config/loggerConfig/logger', () => ({
  infoLog: jest.fn(),
  errorLog: jest.fn()
}));

const axios = require('axios');
const { pool1 } = require('../config/dbConfig/db');

// Create test app
const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);

describe('Login API Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Set default environment variable for testing
    process.env.RBAC_APPLICATION_NAME = 'AribaLogbook';
    process.env.JWT_SECRET = 'test-secret';
    process.env.JWT_EXPIRES_IN = '7d';
  });

  const validAuthToken = 'valid-token-123';
  const rbacEmployeeId = 'EMP001';
  const mockUser = {
    emp_id: rbacEmployeeId,
    emp_name: 'Test User',
    emp_email: 'test@example.com',
    u_id: 'U001',
    flag: 'Active',
    status: 1
  };

  const mockRbacResponse = {
    associations: [
      {
        employee_id: rbacEmployeeId,
        role_name: 'ADMIN',
        role_id: 1,
        association_id: 100,
        application_name: 'AribaLogbook',
        is_active: true
      },
      {
        employee_id: rbacEmployeeId,
        role_name: 'USER',
        role_id: 2,
        association_id: 101,
        application_name: 'AribaLogbook',
        is_active: true
      }
    ]
  };

  // Helper function to mock RBAC API success - FIXED
  const mockRbacSuccess = (customResponse = mockRbacResponse) => {
    const mockGet = jest.fn().mockResolvedValue({ data: customResponse });
    axios.create.mockReturnValue({ get: mockGet });
  };

  test('Should return 400 for password-based login (not supported)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({ emp_email: 'test@example.com', emp_password: 'password123' });
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Password login not supported. Please use RBAC authentication.');
  });

  test('Should return 401 if RBAC API fails', async () => {
    // Mock RBAC API failure
    axios.create.mockReturnValue({
      get: jest.fn().mockRejectedValue(new Error('RBAC API connection failed'))
    });
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Failed to authenticate with RBAC');
  });

  test('Should return 401 if user has no roles for the application', async () => {
    // Mock RBAC API success with no roles for this app
    mockRbacSuccess({
      associations: [
        {
          employee_id: rbacEmployeeId,
          role_name: 'OTHER_ROLE',
          application_name: 'DifferentApp',
          is_active: true
        }
      ]
    });
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('User does not have any roles assigned for AribaLogbook application');
  });

  test('Should return 401 if user not found in master.emp', async () => {
    // Mock RBAC API success with roles
    mockRbacSuccess();
    
    // Mock user not found - empty array
    pool1.query.mockResolvedValueOnce([[]]);
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('User not found in system');
  });

  test('Should return 401 if user is inactive (flag not Active)', async () => {
    // Mock RBAC API success with roles
    mockRbacSuccess();
    
    // Mock inactive user (flag = 'Inactive')
    pool1.query.mockResolvedValueOnce([[{
      ...mockUser,
      flag: 'Inactive',
      status: 1
    }]]);
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('User account is not active');
  });

  test('Should return 401 if user status is 0 (inactive)', async () => {
    // Mock RBAC API success with roles
    mockRbacSuccess();
    
    // Mock inactive user (status = 0)
    pool1.query.mockResolvedValueOnce([[{
      ...mockUser,
      flag: 'Active',
      status: 0
    }]]);
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('User account is not active');
  });

  test('Should login successfully with roles from RBAC', async () => {
    // Mock RBAC API success
    mockRbacSuccess();
    
    // Mock user found
    pool1.query.mockResolvedValueOnce([[mockUser]]);
    
    // Mock JWT token
    jwt.sign.mockReturnValue('fake-token-123');
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('success');
    expect(res.body.token).toBe('fake-token-123');
    expect(res.body.userid).toBe(`${mockUser.u_id}_${mockUser.emp_id}`);
    expect(res.body.roles).toEqual(['ADMIN', 'USER']);
    expect(res.body.source).toBe('rbac');
    expect(res.body.result).toHaveLength(2);
    expect(res.body.result[0]).toHaveProperty('emp_id', mockUser.emp_id);
    expect(res.body.result[0]).toHaveProperty('emp_name', mockUser.emp_name);
    expect(res.body.result[0]).toHaveProperty('designation', 'ADMIN');
    expect(res.body.result[1]).toHaveProperty('designation', 'USER');
    
    // Verify JWT sign was called with correct payload
    expect(jwt.sign).toHaveBeenCalledWith(
      {
        emp_id: mockUser.emp_id,
        emp_email: mockUser.emp_email,
        emp_name: mockUser.emp_name,
        role: ['ADMIN', 'USER']
      },
      'test-secret',
      { expiresIn: '7d' }
    );
  });

  test('Should handle single role correctly', async () => {
    const singleRoleResponse = {
      associations: [
        {
          employee_id: rbacEmployeeId,
          role_name: 'USER',
          role_id: 2,
          association_id: 101,
          application_name: 'AribaLogbook',
          is_active: true
        }
      ]
    };
    
    // Mock RBAC API success
    mockRbacSuccess(singleRoleResponse);
    
    // Mock user found
    pool1.query.mockResolvedValueOnce([[mockUser]]);
    
    jwt.sign.mockReturnValue('fake-token-123');
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(200);
    expect(res.body.roles).toEqual(['USER']);
    expect(res.body.result).toHaveLength(1);
    expect(res.body.result[0].designation).toBe('USER');
  });

  test('Should filter only active associations', async () => {
    const mixedAssociations = {
      associations: [
        {
          employee_id: rbacEmployeeId,
          role_name: 'ADMIN',
          role_id: 1,
          association_id: 100,
          application_name: 'AribaLogbook',
          is_active: true
        },
        {
          employee_id: rbacEmployeeId,
          role_name: 'INACTIVE_ROLE',
          role_id: 3,
          association_id: 102,
          application_name: 'AribaLogbook',
          is_active: false
        }
      ]
    };
    
    // Mock RBAC API success
    mockRbacSuccess(mixedAssociations);
    
    // Mock user found
    pool1.query.mockResolvedValueOnce([[mockUser]]);
    
    jwt.sign.mockReturnValue('fake-token-123');
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(200);
    expect(res.body.roles).toEqual(['ADMIN']);
    expect(res.body.roles).not.toContain('INACTIVE_ROLE');
  });

  test('Should handle RBAC API timeout gracefully', async () => {
    // Mock RBAC API timeout
    axios.create.mockReturnValue({
      get: jest.fn().mockRejectedValue(new Error('timeout of 10000ms exceeded'))
    });
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Failed to authenticate with RBAC');
  });

  test('Should handle server error from database', async () => {
    // Mock RBAC API success
    mockRbacSuccess();
    
    // Mock database error
    pool1.query.mockRejectedValueOnce(new Error('Database connection failed'));
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toBe('Internal server error');
  });

  test('Should handle missing authorization header', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({});
    
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Password login not supported. Please use RBAC authentication.');
  });

  test('Should handle empty body with token', async () => {
    // Mock RBAC API success
    mockRbacSuccess();
    
    // Mock user found
    pool1.query.mockResolvedValueOnce([[mockUser]]);
    
    jwt.sign.mockReturnValue('fake-token-123');
    
    const res = await request(app)
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${validAuthToken}`)
      .send({});
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});