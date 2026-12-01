// Native WFRP 10.2.0 / Warhammer-lib 3.5.1 methods; inert dependencies supplied by tests.
export function nativeWfrpDialog(game) {
 const mergeObject$1 = Object.assign, localize = value => value;
 class Base { async _prepareContext() {} }
 return class extends Base {
async _prepareContext(options) 
    {
        await super._prepareContext(options);
        // Reset values so they don't accumulate 
        this.tooltips.clear();
        this.flags = {};
        this.data.modifiers = {};
        // For some reason cloning the scripts doesn't prevent isActive and isHidden from persisisting
        // So for now, just reset them manually
        this.data.scripts.forEach(script => 
        {
            script.isHidden = false;
            script.isActive = false;
        });

        this.fields = this._defaultFields();

        this.tooltips.start(this);
        mergeObject$1(this.fields, this.initialFields);
        this.tooltips.finish(this, this.context.initialTooltip || localize("WH.Dialog.Initial"));

        await this.computeInitialFields();
        this.tooltips.start(this);
        for(let key in this.userEntry)
        {
            if (["string", "boolean"].includes(typeof this.userEntry[key]))
            {
                foundry.utils.setProperty(this.fields, key, this.userEntry[key]);
            }
            else if (Number.isNumeric(this.userEntry[key]))
            {
                foundry.utils.setProperty(this.fields, key, this.userEntry[key]);
            }
        }
        this.tooltips.finish(this, localize("WH.Dialog.UserEntry"));

        this._hideScripts();
        this._activateScripts();

        await this.computeScripts();
        await this.computeFields();

        Array.from(this.ignoreModifiers).forEach(key => 
        {
            delete this.data.modifiers[key];
        });

        return {
            data : this.data,
            fields : this.fields,
            tooltips : this.tooltips.getTooltips(),
            rollModes : {
                publicroll : "WH.Dialog.RollPublic",
                gmroll : "WH.Dialog.RollPrivate",
                blindroll : "WH.Dialog.RollBlind",
                selfroll : "WH.Dialog.RollSelf"
            }
        };
    }
_onFieldChange(ev) 
    {
        let value = ev.currentTarget.value;
        if (Number.isNumeric(value))
        {
            value = Number(value);
        }

        if (ev.currentTarget.type == "checkbox")
        {
            value = ev.currentTarget.checked;
        }

        this.userEntry[ev.currentTarget.name] = value;

        this.render(true);
    }
async computeState()
    {
        // minimum 0 because we don't want to count -1 advantage as having disadvantage
        this.fields.advantage = Math.max(0, this.fields.advantage);
        this.fields.disadvantage = Math.max(0, this.fields.disadvantage);

        
        if (this.userEntry.state)
        {
            this.fields.state = this.userEntry.state;
            return;
        }
    
        let diff = this.fields.advantage - this.fields.disadvantage;
        if (diff == 0)
        {
            this.fields.state = "normal";
        }
        else if (diff > 0)
        {
            this.fields.state = "adv";
            if (diff > 1)
            {
                this.fields.SL += diff - 1;
                this.tooltips.add("SL", diff - 1, game.i18n.localize("DIALOG.SurplusAdvantageTT"));
            }
        }
        else if (diff < 0)
        {
            this.fields.state = "dis";
            if (diff < -1)
            {
                this.fields.SL += diff + 1;
                this.tooltips.add("SL", diff + 1, game.i18n.localize("DIALOG.SurplusDisadvantageTT"));
            }
        }
    }
 };
}
