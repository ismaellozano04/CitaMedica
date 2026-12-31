(function (modules) {
  function createFamilyCloud(client, security) {
    let activeFamilyId = '';
    let activePassphrase = '';
    let revision = 0;
    let role = '';

    function requireClient() {
      if (!client) throw new Error('Configura primero la conexión con Supabase.');
    }

    function requireActiveFamily() {
      requireClient();
      if (!activeFamilyId || !activePassphrase) {
        throw new Error('Abre una familia e introduce su contraseña de la familia.');
      }
    }

    function validateFamilyData(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)
        || !Array.isArray(value.members)
        || !Array.isArray(value.appointments)
        || !Array.isArray(value.meds)
        || !Array.isArray(value.vaccines)
        || !Array.isArray(value.customSpecialties)) {
        throw new Error('La bóveda familiar no tiene un formato compatible.');
      }
      return value;
    }

    function packState(state) {
      return {
        schemaVersion: 1,
        // La tarjeta sanitaria nunca sale del dispositivo.
        members: (state.members || []).map(({ healthCard, ...member }) => member),
        customSpecialties: state.customSpecialties,
        // Centros, plantas y médicos: se comparten solo dentro de la familia cifrada.
        savedCenters: Array.isArray(state.savedCenters) ? state.savedCenters : [],
        savedDoctors: Array.isArray(state.savedDoctors) ? state.savedDoctors : [],
        savedRooms: Array.isArray(state.savedRooms) ? state.savedRooms : [],
        appointments: state.appointments,
        meds: state.meds,
        vaccines: state.vaccines,
        // Qué persona de la familia es cada cuenta: { userId: memberId }.
        memberAssignments: state.memberAssignments && typeof state.memberAssignments === 'object' ? state.memberAssignments : {},
        auditLog: Array.isArray(state.auditLog) ? state.auditLog.slice(0, 100) : []
      };
    }

    async function encrypt(value, passphrase) {
      if (!window.crypto || !window.crypto.subtle) {
        throw new Error('Este dispositivo no ofrece cifrado seguro; no se enviaron datos.');
      }
      return security.encryptPayload(JSON.stringify(value), passphrase);
    }

    async function decrypt(envelope, passphrase) {
      let value;
      try {
        value = JSON.parse(await security.decryptPayload(envelope, passphrase));
      } catch (error) {
        throw new Error('No se pudo descifrar la familia. Comprueba su contraseña de la familia.');
      }
      return validateFamilyData(value);
    }

    async function listFamilies() {
      requireClient();
      const { data: userResult, error: userError } = await client.auth.getUser();
      if (userError) throw userError;
      if (!userResult.user) throw new Error('Inicia sesión para ver tus familias.');

      const { data: memberships, error: membershipError } = await client
        .from('family_memberships')
        .select('family_id, role')
        .eq('user_id', userResult.user.id);
      if (membershipError) throw membershipError;
      if (!memberships || !memberships.length) return [];

      const familyIds = memberships.map(item => item.family_id);
      const { data: families, error: familyError } = await client
        .from('families')
        .select('id, name')
        .in('id', familyIds)
        .order('name');
      if (familyError) throw familyError;
      const roleById = new Map(memberships.map(item => [item.family_id, item.role]));
      return (families || []).map(family => ({
        ...family,
        role: roleById.get(family.id) || 'member'
      }));
    }

    async function createFamily(name, passphrase, state) {
      requireClient();
      const cleanName = name.trim();
      const cleanPassphrase = passphrase.trim();
      if (!cleanName || cleanName.length > 80) {
        throw new Error('El nombre de la familia debe tener entre 1 y 80 caracteres.');
      }
      if (cleanPassphrase.length < 16) {
        throw new Error('Usa una contraseña de la familia de al menos 16 caracteres.');
      }
      const cipherPayload = await encrypt(packState(state), cleanPassphrase);
      const { data, error } = await client.rpc('create_family_with_vault', {
        p_name: cleanName,
        p_cipher_payload: cipherPayload
      });
      if (error) throw error;
      activeFamilyId = data;
      activePassphrase = cleanPassphrase;
      revision = 1;
      role = 'owner';
      return { id: activeFamilyId, name: cleanName, role };
    }

    async function loadFamily(familyId, passphrase, familyRole = 'member') {
      requireClient();
      const cleanPassphrase = passphrase.trim();
      if (cleanPassphrase.length < 16) {
        throw new Error('Introduce la contraseña de la familia de esta familia (mínimo 16 caracteres).');
      }
      const { data, error } = await client
        .from('family_vaults')
        .select('cipher_payload, revision')
        .eq('family_id', familyId)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('No se encontró la bóveda o tu cuenta no pertenece a esa familia.');
      const familyData = await decrypt(data.cipher_payload, cleanPassphrase);
      activeFamilyId = familyId;
      activePassphrase = cleanPassphrase;
      revision = Number(data.revision);
      role = familyRole;
      return { familyData, revision };
    }

    async function saveFamilyState(state) {
      requireActiveFamily();
      const cipherPayload = await encrypt(packState(state), activePassphrase);
      const { data, error } = await client.rpc('save_family_vault', {
        p_family_id: activeFamilyId,
        p_cipher_payload: cipherPayload,
        p_expected_revision: revision
      });
      if (error) throw error;
      revision = Number(data);
      return revision;
    }

    async function pullFamilyState() {
      requireActiveFamily();
      const { data, error } = await client
        .from('family_vaults')
        .select('cipher_payload, revision')
        .eq('family_id', activeFamilyId)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('La familia ya no está disponible para esta cuenta.');
      const remoteRevision = Number(data.revision);
      if (remoteRevision <= revision) return null;
      const familyData = await decrypt(data.cipher_payload, activePassphrase);
      return { familyData, revision: remoteRevision };
    }

    async function setRevision(value) {
      revision = Number(value);
    }

    function getActiveFamily() {
      return { familyId: activeFamilyId, revision, role };
    }

    function clearActiveFamily() {
      activeFamilyId = '';
      activePassphrase = '';
      revision = 0;
      role = '';
    }

    async function createInvite(familyId, email, role = 'member') {
      requireClient();
      const cleanEmail = email.trim().toLowerCase();
      if (role !== 'member' && role !== 'viewer') {
        throw new Error('Elige si la persona puede editar o solo ver.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Introduce un correo válido para la invitación.');
      }
      const random = new Uint8Array(32);
      if (!window.crypto || !window.crypto.getRandomValues || !window.crypto.subtle) {
        throw new Error('Este dispositivo no puede generar una invitación segura.');
      }
      window.crypto.getRandomValues(random);
      const token = Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('');
      const tokenHash = await security.sha256Hex(token);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const { error } = await client.rpc('issue_family_invite', {
        p_family_id: familyId,
        p_invited_email: cleanEmail,
        p_token_hash: tokenHash,
        p_expires_at: expiresAt,
        p_role: role
      });
      if (error) throw error;
      return token;
    }

    async function acceptInvite(rawToken) {
      requireClient();
      if (!window.crypto || !window.crypto.subtle) {
        throw new Error('Este dispositivo no puede comprobar la invitación de forma segura.');
      }
      const token = rawToken.trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(token)) {
        throw new Error('El código de invitación debe tener 64 caracteres hexadecimales.');
      }
      const tokenHash = await security.sha256Hex(token);
      const { data, error } = await client.rpc('accept_family_invite', {
        p_token_hash: tokenHash
      });
      if (error) throw error;
      return data;
    }

    async function deleteActiveFamily() {
      requireActiveFamily();
      if (role !== 'owner') {
        throw new Error('Solo quien creó la familia puede eliminar toda su bóveda remota.');
      }
      const { error } = await client.rpc('delete_family', {
        p_family_id: activeFamilyId
      });
      if (error) throw error;
      clearActiveFamily();
    }

    async function leaveActiveFamily() {
      requireActiveFamily();
      if (role === 'owner') {
        throw new Error('El administrador debe eliminar la familia completa; no puede retirarse sin transferirla.');
      }
      const { error } = await client.rpc('leave_family', {
        p_family_id: activeFamilyId
      });
      if (error) throw error;
      clearActiveFamily();
    }

    async function recordConsent(privacyVersion, termsVersion, ageConfirmed = false, minimumAge = 0) {
      requireClient();
      const { error } = await client.rpc('record_gdpr_consent', {
        p_privacy_version: privacyVersion,
        p_terms_text_version: termsVersion,
        p_terms_accepted: true,
        p_health_data_accepted: true,
        p_age_minimum_confirmed: ageConfirmed === true,
        p_minimum_age: minimumAge
      });
      if (error) throw error;
    }

    async function deleteAccount() {
      requireClient();
      const { error } = await client.rpc('delete_gdpr_account');
      if (error) throw error;
      clearActiveFamily();
      await client.auth.signOut();
    }

    async function listMembers(familyId) {
      requireClient();
      const { data, error } = await client.rpc('list_family_members', { p_family_id: familyId });
      if (error) throw error;
      return data || [];
    }

    async function listPendingInvites(familyId) {
      requireClient();
      const { data, error } = await client
        .from('family_invites')
        .select('id, invited_email, expires_at')
        .eq('family_id', familyId)
        .is('accepted_at', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    }

    async function removeMember(familyId, userId) {
      requireClient();
      const { error } = await client.rpc('remove_family_member', {
        p_family_id: familyId,
        p_user_id: userId
      });
      if (error) throw error;
    }

    async function cancelInvite(inviteId) {
      requireClient();
      const { error } = await client.rpc('cancel_family_invite', { p_invite_id: inviteId });
      if (error) throw error;
    }

    // Recifra el estado completo con la nueva frase. Los demás miembros deberán abrir la familia con ella.
    async function saveRecoveryEnvelope(recoveryCode) {
      requireActiveFamily();
      if (role !== 'owner') throw new Error('Solo quien creó la familia puede crear la clave de recuperación.');
      const envelope = await security.encryptPayload(activePassphrase, recoveryCode);
      const { error } = await client.rpc('set_family_recovery_envelope', {
        p_family_id: activeFamilyId,
        p_envelope: envelope
      });
      if (error) throw error;
    }

    async function clearRecoveryEnvelope() {
      const { error } = await client.rpc('set_family_recovery_envelope', {
        p_family_id: activeFamilyId,
        p_envelope: null
      });
      if (error) throw error;
    }

    async function recoverPassphrase(familyId, recoveryCode) {
      requireClient();
      const { data, error } = await client.from('families')
        .select('recovery_envelope')
        .eq('id', familyId)
        .maybeSingle();
      if (error) throw error;
      if (!data || !data.recovery_envelope) {
        throw new Error('Esta familia no tiene clave de recuperación. Pide al administrador que cree una nueva.');
      }
      try {
        return (await security.decryptPayload(data.recovery_envelope, recoveryCode.trim())).trim();
      } catch (err) {
        throw new Error('La clave de recuperación no es correcta.');
      }
    }

    async function changePassphrase(newPassphrase, state) {
      requireActiveFamily();
      if (role !== 'owner') throw new Error('Solo quien creó la familia puede cambiar la contraseña de la familia.');
      const cleanPassphrase = newPassphrase.trim();
      if (cleanPassphrase.length < 16) {
        throw new Error('Usa una contraseña de la familia de al menos 16 caracteres.');
      }
      const cipherPayload = await encrypt(packState(state), cleanPassphrase);
      const { data, error } = await client.rpc('save_family_vault', {
        p_family_id: activeFamilyId,
        p_cipher_payload: cipherPayload,
        p_expected_revision: revision
      });
      if (error) throw error;
      revision = Number(data);
      activePassphrase = cleanPassphrase;
      // La clave de recuperación anterior apuntaba a la contraseña vieja: se retira.
      await clearRecoveryEnvelope();
      return revision;
    }

    const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    function normalizeJoinCode(code) {
      return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    }

    function generateJoinCode() {
      if (!window.crypto || !window.crypto.getRandomValues) {
        throw new Error('Este dispositivo no puede generar un código seguro.');
      }
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      // 16 caracteres (80 bits): cada byte mapea sin sesgo porque 256 es múltiplo de 32.
      const chars = Array.from(bytes, b => JOIN_CODE_ALPHABET[b % 32]).join('');
      return chars.match(/.{1,4}/g).join('-');
    }

    async function createJoinCode(familyId) {
      requireClient();
      const code = generateJoinCode();
      const codeHash = await security.sha256Hex(normalizeJoinCode(code));
      const { error } = await client.rpc('set_family_join_code', {
        p_family_id: familyId,
        p_code_hash: codeHash
      });
      if (error) throw error;
      return code;
    }

    async function joinWithCode(code) {
      requireClient();
      const clean = normalizeJoinCode(code);
      if (clean.length !== 16) {
        throw new Error('El código de familia tiene 16 caracteres.');
      }
      const codeHash = await security.sha256Hex(clean);
      const { data, error } = await client.rpc('join_family_with_code', { p_code_hash: codeHash });
      if (error) throw error;
      return data;
    }

    return Object.freeze({
      createJoinCode,
      joinWithCode,
      listFamilies,
      createFamily,
      loadFamily,
      saveFamilyState,
      pullFamilyState,
      setRevision,
      getActiveFamily,
      clearActiveFamily,
      createInvite,
      acceptInvite,
      deleteActiveFamily,
      leaveActiveFamily,
      recordConsent,
      deleteAccount,
      listMembers,
      listPendingInvites,
      removeMember,
      cancelInvite,
      changePassphrase,
      saveRecoveryEnvelope,
      recoverPassphrase
    });
  }

  modules.familyCloud = Object.freeze({ createFamilyCloud });
})(window.GaleniaModules || (window.GaleniaModules = {}));
