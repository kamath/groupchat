import { Composio } from '@composio/core';
import { VercelProvider } from '@composio/vercel';
import { existsSync, readFileSync } from 'fs';

const composio = new Composio({
  apiKey: process.env.COMPOSIO_API_KEY,
  provider: new VercelProvider()
});

const userId = "anirudh@kamath.io";

async function testConnection() {
  console.log('=== Gmail Connection Test ===\n');
  
  try {
    // 1. List all connections
    console.log('1. Checking existing connections...');
    const connectedAccounts = await composio.connectedAccounts.list({
      userIds: [userId],
    });
    
    console.log(`Found ${connectedAccounts.items.length} connected accounts:`);
    connectedAccounts.items.forEach(account => {
      console.log(`- ${account.toolkit.slug}: ${account.id} (${account.status})`);
    });
    
    // 2. Test Gmail tools specifically
    console.log('\n2. Testing Gmail tools...');
    try {
      const tools = await composio.tools.get(userId, { toolkits: ['gmail'] });
      console.log('✅ Gmail tools loaded successfully!');
      console.log('Available tools:', Object.keys(tools));
    } catch (error) {
      console.log('❌ Error loading Gmail tools:');
      if (error instanceof Error) {
        console.log('Error message:', error.message);
        if (error.message.includes('refresh_token')) {
          console.log('\n🔧 OAuth refresh token issue detected!');
          console.log('This means your Gmail connection needs to be re-authenticated.');
          console.log('\nTo fix this:');
          console.log('1. Delete the existing connection');
          console.log('2. Create a new OAuth connection');
          console.log('3. Complete the OAuth flow');
        }
      }
    }
    
    // 3. Check connection.json file
    console.log('\n3. Checking connection.json file...');
    if (existsSync('connection.json')) {
      const connectionData = JSON.parse(readFileSync('connection.json', 'utf8'));
      console.log('Connection.json contents:', connectionData);
    } else {
      console.log('No connection.json file found');
    }
    
  } catch (error) {
    console.error('Error in connection test:', error);
  }
}

testConnection();
