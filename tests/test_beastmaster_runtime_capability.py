import unittest,sys,tempfile,shutil,struct
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from beastmaster_runtime_profile import verify
import pefile
ROOT=Path(__file__).resolve().parents[1]
GAME=Path('C:/魔兽争霸3/Warcraft III Frozen Throne/YY')
DLL=Path('C:/11对战平台/5211game/W3L/Patch/War3/g124e_lo6/Game.dll')
RULES=ROOT/'config/beastmaster-current-runtime-structures.json'
class CurrentRuntimeCapability(unittest.TestCase):
 def fixture(self):
  folder=Path(self.directory.name)
  for file in ['War3.exe','Storm.dll']:shutil.copyfile(GAME/file,folder/file)
  shutil.copyfile(DLL,folder/'Game.dll');return folder
 def setUp(self):self.directory=tempfile.TemporaryDirectory(prefix='bmsl-capability-')
 def tearDown(self):self.directory.cleanup()
 def test_current_loaded_file_identity_and_interfaces(self):
  p=verify(GAME,DLL,RULES);self.assertEqual(p['runtimeCompatibility'],'PASS',p['reasons'])
  self.assertEqual(p['warcraftVersion'],'1.24.4.6387');self.assertEqual(p['warcraftExeVersion'],'1.26.0.6401')
  self.assertEqual(p['boolReturnType'],8);self.assertEqual(p['stackReturnOffsets'],[40,316]);self.assertEqual(len(p['signatures']),26)
 def test_unknown_checksum_hash_still_requires_and_passes_structure(self):
  folder=self.fixture();path=folder/'Game.dll';data=bytearray(path.read_bytes());pe=pefile.PE(data=data)
  offset=pe.OPTIONAL_HEADER.get_field_absolute_offset('CheckSum');data[offset]^=0x80;path.write_bytes(data)
  p=verify(folder,None,RULES);self.assertEqual(p['runtimeCompatibility'],'PASS',p['reasons'])
  self.assertNotEqual(p['gameDllSha256'],'086a0507848e9ef71a26969b248a2c149fa8c281415cc3697c65c11b6c8c3bb4')
 def test_wrong_calling_convention_is_rejected(self):
  folder=self.fixture();path=folder/'Game.dll';data=bytearray(path.read_bytes());pe=pefile.PE(data=data)
  offset=pe.get_offset_from_rva(0x3c6461);data[offset:offset+3]=b'\xc2\x04\x00';path.write_bytes(data)
  p=verify(folder,None,RULES);self.assertEqual(p['runtimeCompatibility'],'FAIL');self.assertTrue(any('GetUnitTypeId' in reason for reason in p['reasons']))
 def test_x64_and_missing_storm_refuse(self):
  folder=self.fixture();path=folder/'Game.dll';data=bytearray(path.read_bytes());pe=pefile.PE(data=data)
  struct.pack_into('<H',data,pe.FILE_HEADER.get_field_absolute_offset('Machine'),0x8664);path.write_bytes(data)
  p=verify(folder,None,RULES);self.assertEqual(p['runtimeCompatibility'],'FAIL');self.assertIn('X86_ABI_REQUIRED',p['reasons'][0])
  (folder/'Storm.dll').unlink();p=verify(folder,None,RULES);self.assertEqual(p['runtimeCompatibility'],'FAIL');self.assertIn('Storm.dll',p['reasons'][0])
if __name__=='__main__':unittest.main()
