import { WebClient } from '@slack/web-api';

async function testPermissions() {
  const token = process.env.SLACK_BOT_TOKEN;
  const client = new WebClient(token);
  
  try {
    // Test what we can access
    console.log('Testing bot permissions...\n');
    
    // Test auth
    const auth = await client.auth.test();
    console.log('✓ Bot Name:', auth.user);
    console.log('✓ Team:', auth.team, '\n');
    
    // Test channels
    const channels = await client.conversations.list({
      types: 'public_channel,private_channel',
      limit: 5
    });
    console.log(`✓ Can see ${channels.channels.length} channels`);
    
    // Test if we can join a public channel
    if (channels.channels.length > 0) {
      const testChannel = channels.channels[0];
      console.log(`\nTrying to read from #${testChannel.name}...`);
      
      try {
        const history = await client.conversations.history({
          channel: testChannel.id,
          limit: 1
        });
        console.log('✓ Can read messages!');
      } catch (e) {
        console.log('✗ Cannot read messages:', e.data?.error || e.message);
        
        if (e.data?.error === 'not_in_channel') {
          console.log('\nAttempting to join channel...');
          try {
            await client.conversations.join({ channel: testChannel.id });
            console.log('✓ Successfully joined!');
          } catch (joinError) {
            console.log('✗ Cannot auto-join:', joinError.data?.error);
            console.log('  → Need "channels:join" scope or manual invite');
          }
        }
      }
    }
    
    // List current scopes
    const scopes = channels.response_metadata?.scopes || [];
    console.log('\nCurrent scopes:', scopes.join(', '));
    
  } catch (error) {
    console.error('Error:', error.message);
  }
}

testPermissions();
