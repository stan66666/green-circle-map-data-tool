import unittest
from test_mechanic_facts import interpret


class DomainInterpreterTests(unittest.TestCase):
    def test_status_positive_native_armor_relation(self):
        r=interpret('call BlzSetUnitArmor(u,5)','unit u')
        self.assertEqual(r['mechanics'][0]['operations'][0]['operationType'],'armor_change')
        self.assertEqual(r['domains']['statuses'][0]['effectState'],'conditional_native_assignment')

    def test_status_negative_tooltip_not_runtime(self):
        r=interpret('local string tooltip="slow armor mark +100"')
        self.assertEqual(r['domains']['statuses'],[])

    def test_status_partial_duration_stack_unproven(self):
        r=interpret("call UnitAddAbility(u,'A000')",'unit u')
        status=r['domains']['statuses'][0]
        self.assertEqual(status['duration']['state'],'unknown');self.assertEqual(status['stack'],'unknown')
        self.assertEqual(status['effectState'],'unknown_status_effect')

    def test_status_unknown_fallback(self):
        r=interpret('call BlzSetUnitArmor(u)')
        self.assertEqual(r['mechanics'][0]['operations'][0]['operationType'],'unknown_operation')
        self.assertEqual(r['mechanics'][0]['coverageStatus'],'unknown')

    def test_economy_positive_assignment(self):
        r=interpret('call SetPlayerState(p,PLAYER_STATE_RESOURCE_GOLD,100)','player p')
        self.assertEqual(r['domains']['economyRules'][0]['resourceType'],['PLAYER_STATE_RESOURCE_GOLD'])

    def test_economy_negative_text_only(self):
        self.assertEqual(interpret('local string t="reward 100 gold"')['domains']['economyRules'],[])

    def test_economy_partial_condition_target_formula(self):
        r=interpret('if GetHeroLevel(u)>2 then\ncall SetPlayerState(p,PLAYER_STATE_RESOURCE_LUMBER,x*2)\nendif')
        e=r['domains']['economyRules'][0];self.assertTrue(e['conditions']);self.assertEqual(e['coverageStatus'],'partial')

    def test_economy_unknown_resource(self):
        r=interpret('call SetPlayerState(p,CUSTOM_STATE,100)')
        self.assertEqual(r['mechanics'][0]['coverageStatus'],'unknown')

    def test_resource_delta_requires_same_player_state_and_positive_scalar(self):
        gain=interpret('call SetPlayerState(p,PLAYER_STATE_RESOURCE_GOLD,GetPlayerState(p,PLAYER_STATE_RESOURCE_GOLD)+100)','player p')
        self.assertEqual(gain['domains']['economyRules'][0]['behavior'],'resource_gain')
        negative=interpret('call SetPlayerState(p,PLAYER_STATE_RESOURCE_GOLD,GetPlayerState(p,PLAYER_STATE_RESOURCE_GOLD)+x)','player p')
        self.assertEqual(negative['domains']['economyRules'][0]['behavior'],'resource_delta')

    def test_incorrect_native_argument_types_do_not_prove_effect(self):
        result=interpret('call BlzSetUnitArmor(x,10)','integer x')
        self.assertFalse(result['mechanics'][0]['applicability']['nativeEffectProven'])
        self.assertEqual(result['mechanics'][0]['playerEffectState'],'unknown')

    def test_nested_getter_wrong_type_and_mana_are_not_certified_hp(self):
        result=interpret('call SetPlayerState(p,PLAYER_STATE_RESOURCE_GOLD,GetPlayerState(5,PLAYER_STATE_RESOURCE_GOLD))','player p')
        self.assertFalse(result['mechanics'][0]['applicability']['nativeEffectProven'])
        result=interpret('if GetUnitState(u,UNIT_STATE_MANA)<50 then\ncall RemoveUnit(u)\nendif','unit u')
        self.assertEqual(result['mechanics'][0]['conditions'][0]['conditionType'],'unknown_condition')

    def test_item_positive_acquire_rawcode(self):
        r=interpret("call UnitAddItemById(u,'I000')",'unit u')
        self.assertEqual(r['domains']['items'][0]['identity']['rawcode'],["'I000'"])

    def test_item_negative_text_not_item(self):
        self.assertEqual(interpret('local string t="treasure unlock"')['domains']['items'],[])

    def test_item_partial_unlock_and_owner(self):
        r=interpret('call UnitAddItem(u,itemHandle)')
        self.assertEqual(r['domains']['items'][0]['unlockRelation'],'unknown')

    def test_item_unknown_unsupported_behavior(self):
        r=interpret("call UnitAddItemById('I000')")
        self.assertEqual(r['mechanics'][0]['operations'][0]['operationType'],'unknown_operation')

    def test_global_positive_dependency_source(self):
        r=interpret('call SetPlayerState(p,PLAYER_STATE_RESOURCE_GOLD,income*2)',prefix='globals\ninteger income\nendglobals\n')
        rule=r['domains']['globalRules'][0]
        self.assertTrue(rule['dependencies'][0].startswith('script-global:'));self.assertTrue(rule['sourceEvidenceIds'])

    def test_global_negative_similar_name_not_rule(self):
        self.assertEqual(interpret('local real globalDamage=2')['domains']['globalRules'],[])

    def test_global_partial_scope_conditions(self):
        r=interpret('if enabled then\ncall BlzSetUnitArmor(u,modifier)\nendif',prefix='globals\nreal modifier\nendglobals\n')
        self.assertEqual(r['domains']['globalRules'][0]['coverageStatus'],'partial')

    def test_global_unknown_lookup_kept(self):
        r=interpret('set x=LoadReal(table,a,b)')
        self.assertTrue(any(o['operationType']=='unknown_operation' for o in r['operationCatalogue']))

    def test_spawn_random_positive(self):
        r=interpret("call CreateUnit(p,'h000',0,0,0)\nset i=GetRandomInt(1,3)")
        self.assertEqual({e['relation'] for e in r['domains']['spawnRandomRules']},{'unit_spawn','random_select'})

    def test_spawn_negative_text_only(self):
        self.assertEqual(interpret('local string t="summon three units"')['domains']['spawnRandomRules'],[])

    def test_random_partial_preserves_order_conditions_bounds(self):
        r=interpret("if i==2 then\ncall CreateUnit(p,'h000',0,0,0)\nendif\nset i=GetRandomInt(1,5)")
        pool=r['domains']['spawnRandomRules'][-1]
        self.assertEqual(pool['bounds'],[['1'],['5']]);self.assertEqual(pool['weight'],'unknown')

    def test_spawn_unknown_dynamic_rawcode(self):
        r=interpret('call CreateUnit(p,FourCC(name),0,0,0)')
        self.assertTrue(any(o['operationType']=='unknown_operation' for o in r['operationCatalogue']))
        self.assertTrue(r['reconciliation'])


if __name__=='__main__':unittest.main()
