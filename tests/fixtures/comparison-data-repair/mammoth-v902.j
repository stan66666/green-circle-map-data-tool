function Bah takes nothing returns nothing
set ir=GetUnitLoc(GetTriggerUnit())
set KL[GetConvertedPlayerId(GetTriggerPlayer())]=IE[GetConvertedPlayerId(GetTriggerPlayer())]
set KM[GetConvertedPlayerId(GetTriggerPlayer())]=FF[GetConvertedPlayerId(GetTriggerPlayer())]
if KL[GetConvertedPlayerId(GetTriggerPlayer())]>=8 then
set KL[GetConvertedPlayerId(GetTriggerPlayer())]=8
else
endif
if KM[GetConvertedPlayerId(GetTriggerPlayer())]>=8. then
set KM[GetConvertedPlayerId(GetTriggerPlayer())]=8.
else
endif
if GetUnitTypeId(GetTriggerUnit())==$48303553 or GetUnitTypeId(GetTriggerUnit())==$48303630 then
set Qg=rw(900.,ir,Condition(function Baf))
call ForGroupBJ(Qg,function Bag)
call DestroyGroup(Qg)
set IG[GetConvertedPlayerId(GetTriggerPlayer())]=I2R(GetHeroStatBJ(bj_HEROSTAT_AGI,GetTriggerUnit(),false)+IF[GetConvertedPlayerId(GetTriggerPlayer())])*150.*I2R(KL[GetConvertedPlayerId(GetTriggerPlayer())])+100.
set IH[GetConvertedPlayerId(GetTriggerPlayer())]=I2R(GetHeroStatBJ(bj_HEROSTAT_INT,GetTriggerUnit(),false)+IF[GetConvertedPlayerId(GetTriggerPlayer())])*240.*KM[GetConvertedPlayerId(GetTriggerPlayer())]+200.
set II[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomReal(IG[GetConvertedPlayerId(GetTriggerPlayer())]/2.,IG[GetConvertedPlayerId(GetTriggerPlayer())])
set IJ[GetConvertedPlayerId(GetTriggerPlayer())]=GetRandomReal(1.,IH[GetConvertedPlayerId(GetTriggerPlayer())])
else
call DoNothing()
endif
if GetSpellAbilityId()==$41304D44 then
if GetUnitTypeId(GetTriggerUnit())==$6E303744 and DistanceBetweenPoints(ir,gD)>=1000. then
if GetRandomInt(1,100)<=15 then
call UnitDamagePointLoc(GetTriggerUnit(),.2,900.,ir,IG[GetConvertedPlayerId(GetTriggerPlayer())]*3.2,ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)
call CreateTextTagUnitBJ("|cffff0303"+(I2S(R2I(IG[GetConvertedPlayerId(GetTriggerPlayer())]*3.2))+"！|r"),GetTriggerUnit(),0,10.,100,60.,0.,0)
call SetTextTagPermanent(GetLastCreatedTextTag(),false)
call SetTextTagVelocityBJ(GetLastCreatedTextTag(),40.,60.)
call SetTextTagFadepoint(GetLastCreatedTextTag(),1.5)
call SetTextTagLifespan(GetLastCreatedTextTag(),1.5)
else
call UnitDamagePointLoc(GetTriggerUnit(),.2,900.,ir,II[GetConvertedPlayerId(GetTriggerPlayer())]/2.5,ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)
call CreateTextTagUnitBJ("|cffff0303"+(I2S(R2I(II[GetConvertedPlayerId(GetTriggerPlayer())]/2.5))+"！|r"),GetTriggerUnit(),0,10.,100,0.,20.,0)
call SetTextTagPermanent(GetLastCreatedTextTag(),false)
call SetTextTagVelocityBJ(GetLastCreatedTextTag(),40.,60.)
call SetTextTagFadepoint(GetLastCreatedTextTag(),1.5)
call SetTextTagLifespan(GetLastCreatedTextTag(),1.5)
endif
else
if GetRandomInt(1,100)<=15 then
call UnitDamagePointLoc(GetTriggerUnit(),.2,900.,ir,IG[GetConvertedPlayerId(GetTriggerPlayer())]*8.,ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)
call CreateTextTagUnitBJ("|cffff0303"+(I2S(R2I(IG[GetConvertedPlayerId(GetTriggerPlayer())]*8.))+"！|r"),GetTriggerUnit(),0,10.,100,60.,0.,0)
call SetTextTagPermanent(GetLastCreatedTextTag(),false)
call SetTextTagVelocityBJ(GetLastCreatedTextTag(),40.,60.)
call SetTextTagFadepoint(GetLastCreatedTextTag(),1.5)
call SetTextTagLifespan(GetLastCreatedTextTag(),1.5)
else
call UnitDamagePointLoc(GetTriggerUnit(),.2,900.,ir,II[GetConvertedPlayerId(GetTriggerPlayer())],ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)
call CreateTextTagUnitBJ("|cffff0303"+(I2S(R2I(II[GetConvertedPlayerId(GetTriggerPlayer())]))+"！|r"),GetTriggerUnit(),0,10.,100,0.,0.,0)
call SetTextTagPermanent(GetLastCreatedTextTag(),false)
call SetTextTagVelocityBJ(GetLastCreatedTextTag(),40.,60.)
call SetTextTagFadepoint(GetLastCreatedTextTag(),1.5)
call SetTextTagLifespan(GetLastCreatedTextTag(),1.5)
endif
endif
else
call DoNothing()
endif
if GetSpellAbilityId()==$41304D45 then
if GetUnitTypeId(GetTriggerUnit())==$6E303744 and DistanceBetweenPoints(ir,gD)>=1000. then
if GetRandomInt(1,100)<=5 then
call UnitDamagePointLoc(GetTriggerUnit(),.2,900.,ir,IJ[GetConvertedPlayerId(GetTriggerPlayer())]*8.,ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)
call CreateTextTagUnitBJ("|cffff0303"+(I2S(R2I(IJ[GetConvertedPlayerId(GetTriggerPlayer())]*8.))+"！|r"),GetTriggerUnit(),0,10.,100,60.,0.,0)
call SetTextTagPermanent(GetLastCreatedTextTag(),false)
call SetTextTagVelocityBJ(GetLastCreatedTextTag(),40.,120.)
call SetTextTagFadepoint(GetLastCreatedTextTag(),1.5)
call SetTextTagLifespan(GetLastCreatedTextTag(),1.5)
else
call UnitDamagePointLoc(GetTriggerUnit(),.2,900.,ir,IJ[GetConvertedPlayerId(GetTriggerPlayer())]/2.5,ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)
call CreateTextTagUnitBJ("|cffff0303"+(I2S(R2I(IJ[GetConvertedPlayerId(GetTriggerPlayer())]/2.5))+"！|r"),GetTriggerUnit(),0,10.,100,0.,20.,0)
call SetTextTagPermanent(GetLastCreatedTextTag(),false)
call SetTextTagVelocityBJ(GetLastCreatedTextTag(),40.,120.)
call SetTextTagFadepoint(GetLastCreatedTextTag(),1.5)
call SetTextTagLifespan(GetLastCreatedTextTag(),1.5)
endif
else
if GetRandomInt(1,100)<=5 then
call UnitDamagePointLoc(GetTriggerUnit(),.2,900.,ir,IJ[GetConvertedPlayerId(GetTriggerPlayer())]*20.,ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)
call CreateTextTagUnitBJ("|cffff0303"+(I2S(R2I(IJ[GetConvertedPlayerId(GetTriggerPlayer())]*20.))+"！|r"),GetTriggerUnit(),0,10.,100,60.,0.,0)
call SetTextTagPermanent(GetLastCreatedTextTag(),false)
call SetTextTagVelocityBJ(GetLastCreatedTextTag(),40.,120.)
call SetTextTagFadepoint(GetLastCreatedTextTag(),1.5)
call SetTextTagLifespan(GetLastCreatedTextTag(),1.5)
else
call UnitDamagePointLoc(GetTriggerUnit(),.2,900.,ir,IJ[GetConvertedPlayerId(GetTriggerPlayer())],ATTACK_TYPE_HERO,DAMAGE_TYPE_NORMAL)
call CreateTextTagUnitBJ("|cffff0303"+(I2S(R2I(IJ[GetConvertedPlayerId(GetTriggerPlayer())]))+"！|r"),GetTriggerUnit(),0,10.,100,0.,0.,0)
call SetTextTagPermanent(GetLastCreatedTextTag(),false)
call SetTextTagVelocityBJ(GetLastCreatedTextTag(),40.,120.)
call SetTextTagFadepoint(GetLastCreatedTextTag(),1.5)
call SetTextTagLifespan(GetLastCreatedTextTag(),1.5)
endif
endif
else
call DoNothing()
endif
call RemoveLocation(ir)
if GetUnitAbilityLevelSwapped($41304D48,GetTriggerUnit())==1 then
set IF[GetConvertedPlayerId(GetTriggerPlayer())]=GetHeroStatBJ(bj_HEROSTAT_STR,GetTriggerUnit(),false)
else
call DoNothing()
endif
if KG==1 and GetRandomInt(1,10)<=4 then
call UnitResetCooldown(GetTriggerUnit())
else
call DoNothing()
endif
endfunction